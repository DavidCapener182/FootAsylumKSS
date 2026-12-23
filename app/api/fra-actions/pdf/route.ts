import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { requireRole } from '@/lib/auth'
import { getFraActionReadScope } from '@/lib/fra/action-access'
import { hasActionSource, loadIssuedFras } from '@/lib/fra/issued-documents'
import { isSharePointFraPdf } from '@/lib/fra/sharepoint-pdf'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const unavailable = () => new NextResponse(null, { status: 404 })

export async function GET(request: NextRequest) {
  const { profile } = await requireRole(['admin', 'ops', 'client_admin', 'area_manager'])
  const storeId = request.nextUrl.searchParams.get('storeId')
  const actionId = request.nextUrl.searchParams.get('actionId')
  const documentId = request.nextUrl.searchParams.get('documentId')
  if ((!storeId && !actionId) || (storeId && !uuid.test(storeId)) || (actionId && !uuid.test(actionId))
    || (documentId !== null && (actionId || !storeId || (!uuid.test(documentId) && !/^[a-f0-9]{64}$/.test(documentId))))) {
    return new NextResponse(null, { status: 400 })
  }
  const scope = await getFraActionReadScope(profile)
  if (scope.kind === 'denied') return unavailable()
  const allowed = (id: string) => scope.kind === 'kss_all' || scope.storeIds.includes(id)
  if (storeId && !allowed(storeId)) return unavailable()

  const admin = createAdminSupabaseClient()
  let path: string
  let expectedHash: string | undefined
  if (actionId) {
    const { data: action } = await admin.from('fa_fra_actions')
      .select('store_id,source_origin,pdf_path,pdf_sha256').eq('id', actionId).maybeSingle()
    if (!action || !allowed(action.store_id) || (storeId && action.store_id !== storeId)) return unavailable()
    const reports = await loadIssuedFras([action.store_id])
    if (!hasActionSource(action, reports) || !action.pdf_path || !action.pdf_sha256) return unavailable()
    path = action.pdf_path
    expectedHash = action.pdf_sha256
  } else {
    if (!storeId) return unavailable()
    const reports = await loadIssuedFras([storeId])
    const report = reports.find(row => row.storeId === storeId && (!documentId || row.id === documentId))
    if (!report) return unavailable()
    path = report.path
    expectedHash = report.sha256
  }
  if (!actionId && isSharePointFraPdf(path)) {
    return NextResponse.redirect(path, { headers: { 'Cache-Control': 'private, no-store' } })
  }
  if (!/^(fra|store)\/[A-Za-z0-9/_-]+\.pdf$/.test(path)) return unavailable()
  const { data: pdf, error } = await admin.storage.from('fa-attachments').download(path)
  if (error || !pdf) return unavailable()
  if (expectedHash && createHash('sha256').update(Buffer.from(await pdf.arrayBuffer())).digest('hex') !== expectedHash) {
    return new NextResponse(null, { status: 409 })
  }
  return new NextResponse(pdf.stream(), { headers: {
    'Content-Type': 'application/pdf', 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  } })
}
