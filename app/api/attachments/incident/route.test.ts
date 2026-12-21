import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './route'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), incident: vi.fn(), existing: vi.fn(), upload: vi.fn(),
  remove: vi.fn(), insert: vi.fn(), log: vi.fn(), revalidate: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))
vi.mock('@/lib/activity-log', () => ({ logActivity: mocks.log }))
vi.mock('@/lib/permissions', () => ({
  requirePermission: mocks.auth,
  isPermissionError: (error: {status?: number}) => error.status === 403,
}))

const incidentId = 'f32afa0c-6c8b-4018-a7df-374ec41e8972'
const fileId = '225020c0-06af-44ae-9d25-243014174342'
const origin = 'https://example.test'
function request(file = new File(['%PDF-1.4 Sample'], 'evidence.pdf', { type: 'application/pdf' }), from = origin) {
  const body = new FormData()
  body.set('file', file)
  body.set('fileId', fileId)
  body.set('incidentId', incidentId)
  return new NextRequest(origin + '/api/attachments/incident', { method: 'POST', headers: { origin: from }, body })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({
    userId: 'reporter',
    supabase: {
      from: (name: string) => ({
        select() { return this },
        eq() { return this },
        maybeSingle: name === 'fa_incidents' ? mocks.incident : mocks.existing,
        insert: mocks.insert,
      }),
      storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) },
    },
  })
  mocks.incident.mockResolvedValue({ data: { id: incidentId } })
  mocks.existing.mockResolvedValue({ data: null })
  mocks.upload.mockResolvedValue({ error: null })
  mocks.insert.mockResolvedValue({ error: null })
})

describe('incident evidence', () => {
  it('rejects unsolicited or unauthorised uploads before reading files', async () => {
    expect((await POST(request(undefined, 'https://other.test'))).status).toBe(403)
    expect(mocks.auth).not.toHaveBeenCalled()
    mocks.auth.mockRejectedValue({ status: 403 })
    expect((await POST(request())).status).toBe(403)
    expect(mocks.auth).toHaveBeenCalledWith('uploadEvidence')
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('requires a nonempty file and a current incident', async () => {
    expect((await POST(request(new File([], 'empty.jpg')))).status).toBe(400)
    mocks.incident.mockResolvedValue({ data: null })
    expect((await POST(request())).status).toBe(404)
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('saves a file under the incident and returns the matching receipt', async () => {
    const response = await POST(request())
    expect(await response.json()).toEqual({ id: fileId })
    const [path, file] = mocks.upload.mock.calls[0]
    expect(path).toMatch(new RegExp(`^incident/${incidentId}/[a-f0-9-]+\\.pdf$`))
    expect(await file.text()).toBe('%PDF-1.4 Sample')
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
      id: fileId, entity_id: incidentId, entity_type: 'incident', file_path: path,
      file_name: 'evidence.pdf', uploaded_by_user_id: 'reporter',
    }))
    expect(mocks.log).toHaveBeenCalledTimes(1)
    expect(mocks.revalidate).toHaveBeenCalledWith('/incidents/' + incidentId)
  })

  it('acknowledges a retry after a lost response without a second upload or log entry', async () => {
    mocks.existing.mockResolvedValue({ data: { id: fileId } })
    expect(await (await POST(request())).json()).toEqual({ id: fileId })
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.log).not.toHaveBeenCalled()
  })

  it('leaves a failed attachment available for retry and removes the unlinked copy', async () => {
    mocks.insert.mockResolvedValue({ error: { code: '23505' } })
    expect((await POST(request())).status).toBe(503)
    expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0][0]])
    expect(mocks.log).not.toHaveBeenCalled()
  })
})
