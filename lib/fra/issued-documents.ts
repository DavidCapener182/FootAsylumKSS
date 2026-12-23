import 'server-only'

import { createHash } from 'node:crypto'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'
import { isSharePointFraPdf } from '@/lib/fra/sharepoint-pdf'

export type IssuedFra = {
  id: string
  storeId: string
  date: string
  path: string
  sha256?: string
}

type Store = { id: string; fire_risk_assessment_date: string | null; fire_risk_assessment_pdf_path: string | null }
type History = { id: string; store_id: string; visit_date: string; pdf_path: string | null }
type Publication = {
  id: string
  instance_id: string
  store_id: string
  pdf_path: string
  pdf_sha256: string
  confirmed_at: string | null
  fa_audit_instances: { store_id: string; status: string; conducted_at: string | null }
}

function isStoreFra(path: string, storeId: string) {
  return path.startsWith(`store/${storeId}/fra-`) && /^store\/[a-f0-9-]+\/fra-[a-z0-9_-]+\.pdf$/i.test(path)
}

// A confirmed SafeHub report may predate its history entry. Key by store and
// file, keep existing history links stable and never infer issue from a draft.
export function mergeIssuedFras(stores: Store[], history: History[], publications: Publication[]) {
  const result: IssuedFra[] = []
  const byId = new Map(stores.map(store => [store.id, store]))
  for (const store of byId.values()) {
    const files = new Map<string, IssuedFra>()
    const storeId = store.id
    const current = store.fire_risk_assessment_pdf_path
    for (const row of publications) {
      const audit = row.fa_audit_instances
      const path = row.pdf_path
      if (row.store_id !== storeId || !row.confirmed_at || audit?.store_id !== storeId ||
        audit.status !== 'completed' || !audit.conducted_at || !/^[a-f0-9]{64}$/.test(row.pdf_sha256) ||
        !path.startsWith(`fra/${row.instance_id}/published/`) || !/^fra\/[a-f0-9-]+\/published\/[a-z0-9_-]+\.pdf$/i.test(path)) continue
      files.set(path, { id: row.id, storeId, date: audit.conducted_at.slice(0, 10), path, sha256: row.pdf_sha256 })
    }
    for (const row of history) {
      const path = row.pdf_path
      if (row.store_id !== storeId || !path) continue
      const confirmed = files.get(path)
      if (confirmed) {
        files.set(path, { ...confirmed, id: row.id })
      } else if (isStoreFra(path, storeId) || isSharePointFraPdf(path) ||
        (path === current && /^fra\/[a-f0-9-]+\/generated\/FRA-[a-z0-9_-]+\.pdf$/i.test(path))) {
        files.set(path, { id: row.id, storeId, date: row.visit_date, path })
      }
    }
    // Older manual uploads only populated the store record. Bind the fallback
    // identifier to the exact file so a replacement cannot change an old link.
    if (current && !files.has(current) && store.fire_risk_assessment_date && isStoreFra(current, storeId)) {
      const id = createHash('sha256').update(current).digest('hex')
      files.set(current, { id, storeId, date: store.fire_risk_assessment_date, path: current })
    }
    result.push(...[...files.values()].sort((a, b) =>
      b.date.localeCompare(a.date) || Number(b.path === current) - Number(a.path === current)))
  }
  return result
}

/** Only pass the store IDs already authorised for the signed-in profile. */
export async function loadIssuedFras(storeIds: string[]) {
  if (!storeIds.length) return []
  const admin = createAdminSupabaseClient()
  const [stores, history, publications] = await Promise.all([
    admin.from('fa_stores').select('id,fire_risk_assessment_date,fire_risk_assessment_pdf_path').in('id', storeIds),
    admin.from('fa_store_audit_history').select('id,store_id,visit_date,pdf_path')
      .in('store_id', storeIds).eq('kind', 'FRA').not('pdf_path', 'is', null).order('visit_date', { ascending: false }),
    admin.from('fa_fra_publications')
      .select('id,instance_id,store_id,pdf_path,pdf_sha256,confirmed_at,fa_audit_instances!inner(store_id,status,conducted_at)')
      .in('store_id', storeIds).not('confirmed_at', 'is', null).order('confirmed_at', { ascending: false }),
  ])
  if (stores.error || history.error || publications.error) throw new Error('Unable to load issued FRA documents')
  const allowed = new Set(storeIds)
  return mergeIssuedFras((stores.data || []).filter(store => allowed.has(store.id)), history.data || [],
    (publications.data || []) as unknown as Publication[])
}

type ActionSource = { store_id: string; source_origin: string; pdf_path: string | null }

// A corrected store attachment must not keep serving another site's report
// through an imported action. Preserve the original action and event records.
export function hasActionSource(action: ActionSource, reports: IssuedFra[]) {
  return action.source_origin !== 'historical_pdf' ||
    reports.some(report => report.storeId === action.store_id && report.path === action.pdf_path)
}

export async function isAttachedAction(action: ActionSource) {
  return action.source_origin !== 'historical_pdf' || hasActionSource(action, await loadIssuedFras([action.store_id]))
}
