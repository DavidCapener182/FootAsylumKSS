import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'
import { extractFraRiskRatingFromResponses, type FRAResponseLike } from '@/lib/fra/risk-rating-from-responses'
import type { FRARow } from '@/components/fra/fra-table'

const storeRowSchema = z.object({
  id: z.string().uuid(),
  store_code: z.string().nullable(),
  store_name: z.string(),
  region: z.string().nullable(),
  city: z.string().nullable(),
  is_active: z.boolean(),
  compliance_audit_1_date: z.string().nullable(),
  compliance_audit_2_date: z.string().nullable(),
  fire_risk_assessment_date: z.string().nullable(),
  fire_risk_assessment_pdf_path: z.string().nullable(),
  fire_risk_assessment_notes: z.string().nullable(),
  fire_risk_assessment_pct: z.number().nullable(),
})

const fraAuditSchema = z.object({
  id: z.string().uuid(),
  store_id: z.string().uuid().nullable(),
  fra_overall_risk_rating: z.string().nullable(),
  conducted_at: z.string().nullable(),
  created_at: z.string(),
  fa_audit_templates: z.union([
    z.object({ category: z.string().nullable() }),
    z.array(z.object({ category: z.string().nullable() })),
  ]).nullable(),
  fa_audit_responses: z.array(z.object({
    response_value: z.unknown().optional(),
    response_json: z.unknown().optional(),
    fa_audit_template_questions: z.unknown().optional(),
  }).passthrough()).nullable(),
}).passthrough()

function templateCategory(value: z.infer<typeof fraAuditSchema>['fa_audit_templates']) {
  return Array.isArray(value) ? value[0]?.category : value?.category
}

const issuedSchema = z.object({
  id: z.string().uuid(),
  store_id: z.string().uuid(),
  assessmentDate: z.string().nullable(),
  storePath: z.string().nullable(),
  rating: z.enum(['Tolerable', 'Moderate', 'Substantial', 'Intolerable']).nullable(),
})

type FraAttachment = Pick<FRARow, 'id' | 'fire_risk_assessment_date' | 'fire_risk_assessment_pdf_path'>

function studioDraftId(store: FraAttachment) {
  const match = /^store\/([a-f0-9-]{36})\/fra-studio-([a-f0-9-]{36})-[a-f0-9-]{36}\.pdf$/.exec(store.fire_risk_assessment_pdf_path ?? '')
  return match && match[1] === store.id ? match[2] : null
}

function studioResult(store: FraAttachment, issued: z.infer<typeof issuedSchema> | undefined) {
  const matches = issued?.store_id === store.id && issued.storePath === store.fire_risk_assessment_pdf_path &&
    issued.assessmentDate === store.fire_risk_assessment_date
  return {
    has_signed_studio_fra: matches,
    fire_risk_assessment_rating: matches ? issued.rating : null,
    fire_risk_assessment_instance_id: null,
  }
}

export function presentFraRows(storeRows: unknown[], auditRows: unknown[], issuedRows: unknown[] = []): FRARow[] {
  const assessments = new Map(z.array(issuedSchema).parse(issuedRows).map(row => [row.id, row]))
  const stores = z.array(storeRowSchema).parse(storeRows)
  const audits = z.array(fraAuditSchema).parse(auditRows)
  const latestByStore = new Map<string, z.infer<typeof fraAuditSchema>>()

  for (const audit of audits) {
    if (!audit.store_id || latestByStore.has(audit.store_id)) continue
    if (templateCategory(audit.fa_audit_templates) !== 'fire_risk_assessment') continue
    latestByStore.set(audit.store_id, audit)
  }

  return stores.map((store) => {
    const draftId = studioDraftId(store)
    if (draftId) {
      // Never put an older SafeHub result beside a newly issued Studio PDF.
      return { ...store, ...studioResult(store, assessments.get(draftId)) }
    }
    const audit = latestByStore.get(store.id)
    const responses = (audit?.fa_audit_responses || []) as FRAResponseLike[]
    const evidenceRating = audit ? extractFraRiskRatingFromResponses(responses) : null
    const storedRating = audit?.fra_overall_risk_rating?.trim() || null
    return {
      ...store,
      fire_risk_assessment_rating: evidenceRating ?? storedRating,
      fire_risk_assessment_instance_id: audit?.id || null,
    }
  })
}

export async function getFraTrackerRows(): Promise<FRARow[]> {
  const supabase = createClient()
  const [storesResult, auditsResult] = await Promise.all([
    supabase
      .from('fa_stores')
      .select('id, store_code, store_name, region, city, is_active, compliance_audit_1_date, compliance_audit_2_date, fire_risk_assessment_date, fire_risk_assessment_pdf_path, fire_risk_assessment_notes, fire_risk_assessment_pct')
      .order('region', { ascending: true })
      .order('store_name', { ascending: true }),
    supabase
      .from('fa_audit_instances')
      .select(`store_id, id, fra_overall_risk_rating, conducted_at, created_at,
        fa_audit_templates!inner(category),
        fa_audit_responses(response_value, response_json, fa_audit_template_questions(question_text))`)
      .eq('status', 'completed')
      .order('conducted_at', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  if (storesResult.error) throw new Error(`Unable to load FRA stores: ${storesResult.error.message}`)
  if (auditsResult.error) throw new Error(`Unable to load FRA assessments: ${auditsResult.error.message}`)
  const stores = storesResult.data ?? []
  return presentFraRows(stores, auditsResult.data ?? [], await issuedRatings(stores))
}

async function issuedRatings(stores: FraAttachment[]) {
  const ids = stores.map(studioDraftId).filter((id): id is string => id !== null)
  if (!ids.length) return []

  // Only fetch the rating for reports attached to stores the signed-in user
  // can already see. Never load private signatures or the audit snapshots here.
  const issued = await createAdminSupabaseClient()
    .from('fa_fra_pilot_drafts')
    .select('id,store_id,assessmentDate:review->>assessmentDate,storePath:review->signedOff->issued->>storePath,rating:review->signedOff->issued->>rating')
    .in('id', ids)
  if (issued.error) {
    // The store and signed file should still be accessible if the rating is temporarily unavailable.
    console.error('Unable to load signed FRA ratings', issued.error.code)
    return []
  }
  return issued.data ?? []
}

export async function getStudioFraForStore(store: FraAttachment) {
  const id = studioDraftId(store)
  if (!id) return {}
  const rows = z.array(issuedSchema).parse(await issuedRatings([store]))
  return studioResult(store, rows.find(row => row.id === id))
}
