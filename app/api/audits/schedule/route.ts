import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requirePermission } from '@/lib/permissions'

const dateTime = z.string().datetime({ offset: true, local: true })
  .refine(value => Number.isFinite(Date.parse(value)))

const schema = z.object({
  storeId: z.string().uuid(),
  templateId: z.string().uuid(),
  auditorId: z.string().uuid(),
  scheduledAt: dateTime,
  dueAt: dateTime,
})

export async function POST(request: Request) {
  const { supabase } = await requirePermission('manageAudits')
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Choose a store, template, auditor and both dates.' }, { status: 400 })
  }
  const body = parsed.data
  const scheduledAt = new Date(body.scheduledAt).toISOString()
  const dueAt = new Date(body.dueAt).toISOString()
  if (dueAt <= scheduledAt) return NextResponse.json({ error: 'Due time must be after the scheduled time' }, { status: 400 })
  const { data, error } = await supabase.from('fa_audit_instances').insert({
    template_id: body.templateId,
    store_id: body.storeId,
    conducted_by_user_id: body.auditorId,
    assigned_auditor_user_id: body.auditorId,
    scheduled_at: scheduledAt,
    due_at: dueAt,
    status: 'draft',
  }).select(`id, status, scheduled_at, due_at, evidence_complete,
    store:fa_stores!fa_audit_instances_store_id_fkey(store_name, store_code),
    template:fa_audit_templates!fa_audit_instances_template_id_fkey(title),
    auditor:fa_profiles!fa_audit_instances_assigned_auditor_user_id_fkey(full_name)`).single()
  if (error) return NextResponse.json({ error: 'Unable to schedule audit' }, { status: 500 })
  return NextResponse.json({ schedule: data }, { status: 201 })
}
