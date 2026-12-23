import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const storeId = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const actionId = '33333333-3333-4333-8333-333333333333'
const documentId = '44444444-4444-4444-8444-444444444444'
const path = `store/${storeId}/fra-123.pdf`
const bytes = Buffer.from('%PDF-1.7\nTest')
const sha256 = createHash('sha256').update(bytes).digest('hex')
const report = { id: documentId, storeId, date: '2026-07-16', path, sha256 }
const mocks = vi.hoisted(() => ({ load: vi.fn(), scope: vi.fn(), download: vi.fn(), action: vi.fn() }))

vi.mock('@/lib/auth', () => ({ requireRole: async () => ({ profile: { role: 'client_admin', account_status: 'active' } }) }))
vi.mock('@/lib/fra/action-access', () => ({ getFraActionReadScope: mocks.scope }))
vi.mock('@/lib/fra/issued-documents', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/fra/issued-documents')>(), loadIssuedFras: mocks.load,
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: () => ({
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.action }) }) }),
  storage: { from: () => ({ download: mocks.download }) },
}) }))
import { GET } from './route'

const get = (params: Record<string, string>) => GET(new NextRequest(`https://example.test/api/fra-actions/pdf?${new URLSearchParams(params)}`))

describe('saved FRA PDF links', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.load.mockResolvedValue([report])
    mocks.scope.mockResolvedValue({ kind: 'client_stores', storeIds: [storeId], role: 'client_admin' })
    mocks.action.mockResolvedValue({ data: { store_id: storeId, source_origin: 'historical_pdf', pdf_path: path, pdf_sha256: sha256 } })
    mocks.download.mockResolvedValue({ data: new Blob([new Uint8Array(bytes)]) })
  })

  it('opens a dated PDF in the assigned store even without any actions', async () => {
    const response = await get({ storeId, documentId })
    expect(mocks.action).not.toHaveBeenCalled()
    expect(mocks.load).toHaveBeenCalledWith([storeId])
    expect(mocks.download).toHaveBeenCalledWith(path)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes)
  })

  it('does not fall through to another store or file', async () => {
    expect((await get({ storeId: other, documentId })).status).toBe(404)
    expect(mocks.load).not.toHaveBeenCalled()
    expect((await get({ storeId, documentId: other })).status).toBe(404)
    expect((await get({ storeId, documentId: path })).status).toBe(400)
    expect((await get({ storeId, documentId, actionId })).status).toBe(400)
    expect(mocks.download).not.toHaveBeenCalled()
  })

  it('blocks detached action PDFs even for internal staff and preserves exact attached action access', async () => {
    mocks.scope.mockResolvedValue({ kind: 'kss_all' })
    mocks.load.mockResolvedValue([{ ...report, path: `store/${storeId}/fra-other.pdf` }])
    expect((await get({ actionId })).status).toBe(404)
    expect(mocks.download).not.toHaveBeenCalled()
    mocks.load.mockResolvedValue([report])
    expect((await get({ actionId })).status).toBe(200)
  })

  it('refuses a changed publication or action PDF', async () => {
    mocks.download.mockResolvedValue({ data: new Blob(['different']) })
    expect((await get({ storeId, documentId })).status).toBe(409)
    expect((await get({ actionId })).status).toBe(409)
  })
})
