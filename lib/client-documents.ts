import 'server-only'

import type { UserProfile } from '@/lib/auth'
import { getFraActionReadScope } from '@/lib/fra/action-access'
import { loadIssuedFras } from '@/lib/fra/issued-documents'
import { reportStoreLabel } from '@/lib/fra/report-label'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export type ClientDocumentKind = 'H&S' | 'FRA'
export type ClientDocument = {
  id: string
  storeId: string
  storeCode: string
  storeName: string
  kind: ClientDocumentKind
  auditNumber: number | null
  visitDate: string | null
}

type StoreRow = {
  id: string
  store_code: string | null
  store_name: string | null
  address_line_1: string | null
  compliance_audit_2_planned_date: string | null
}

type HistoryRow = {
  id: string
  store_id: string
  kind: ClientDocumentKind
  audit_number: number | null
  visit_date: string
  pdf_path: string | null
}

export async function getClientDocumentStores(profile: UserProfile) {
  if (!['client_admin', 'area_manager'].includes(profile.role)) return []
  const scope = await getFraActionReadScope(profile)
  if (scope.kind !== 'client_stores' || scope.role !== profile.role || !scope.storeIds.length) return []
  const admin = createAdminSupabaseClient()
  const { data, error } = await admin.from('fa_stores')
    .select('id,store_code,store_name,address_line_1,compliance_audit_2_planned_date')
    .in('id', scope.storeIds).order('store_name')
  if (error) throw new Error('Unable to load client documents')
  return (data || []) as StoreRow[]
}

export async function getClientDocuments(profile: UserProfile): Promise<ClientDocument[]> {
  const stores = await getClientDocumentStores(profile)
  if (!stores.length) return []
  const storeById = new Map(stores.map(store => [store.id, store]))
  const ids = [...storeById.keys()]
  const [audits, fras] = await Promise.all([
    createAdminSupabaseClient().from('fa_store_audit_history')
      .select('id,store_id,kind,audit_number,visit_date,pdf_path')
      .in('store_id', ids).eq('kind', 'H&S').not('pdf_path', 'is', null)
      .order('visit_date', { ascending: false }),
    loadIssuedFras(ids),
  ])
  if (audits.error) throw new Error('Unable to load document history')
  const history: HistoryRow[] = (audits.data || []).filter(row => row.kind === 'H&S' && row.pdf_path)
  for (const fra of fras) {
    history.push({ id: fra.id, store_id: fra.storeId, kind: 'FRA', audit_number: null, visit_date: fra.date, pdf_path: fra.path })
  }
  return history.filter(row => storeById.has(row.store_id) && (row.kind === 'H&S' || row.kind === 'FRA'))
    .map(row => {
      const store = storeById.get(row.store_id)!
      return { id: row.id, storeId: row.store_id, storeCode: store.store_code || '', storeName: reportStoreLabel(store), kind: row.kind, auditNumber: row.audit_number, visitDate: row.visit_date }
    }).sort((a, b) => a.storeName.localeCompare(b.storeName) || (b.visitDate || '').localeCompare(a.visitDate || ''))
}

export async function getClientDocumentPath(profile: UserProfile, storeId: string, documentId: string): Promise<string | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(storeId)) return null
  const stores = await getClientDocumentStores(profile)
  if (!stores.some(row => row.id === storeId)) return null
  if (!/^(?:[0-9a-f]{8}-[0-9a-f-]{27}|[0-9a-f]{64})$/i.test(documentId)) return null
  const reports = await loadIssuedFras([storeId])
  const report = reports.find(row => row.storeId === storeId && row.id === documentId)
  if (report) return report.path
  if (documentId.length !== 36) return null
  const { data, error } = await createAdminSupabaseClient().from('fa_store_audit_history')
    .select('pdf_path,kind').eq('id', documentId).eq('store_id', storeId).maybeSingle()
  if (error || !data || data.kind !== 'H&S') return null
  return data.pdf_path || null
}
