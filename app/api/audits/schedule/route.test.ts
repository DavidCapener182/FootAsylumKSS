import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './route'

const { requirePermission, insert } = vi.hoisted(() => ({ requirePermission: vi.fn(), insert: vi.fn() }))
vi.mock('@/lib/permissions', () => ({ requirePermission }))

const request = (body: string) => new Request('http://localhost/api/audits/schedule', { method: 'POST', body })
const form = {
  storeId: '81142abd-2ec8-4470-a244-b9b148bc7591',
  templateId: 'd5034d5b-ec9a-4138-9c22-0f1275d3ceb0',
  auditorId: '734250ed-a72d-49a6-beb1-4a8024d1dfbb',
  scheduledAt: '2027-07-05T13:30:00+01:00',
  dueAt: '2027-07-05T15:30:00+01:00',
}

beforeEach(() => {
  vi.clearAllMocks()
  requirePermission.mockResolvedValue({ supabase: { from: () => ({ insert }) } })
  insert.mockReturnValue({ select: () => ({ single: () => ({ data: { id: 'test' }, error: null }) }) })
})

describe('SafeHub scheduling', () => {
  it.each(['{', '{}', JSON.stringify({ ...form, scheduledAt: '2027-07-05T13:30:00+40:00' }),
    JSON.stringify({ ...form, dueAt: form.scheduledAt }), JSON.stringify({ ...form, dueAt: '2027-07-05T11:00:00Z' })])(
    'rejects malformed input or a non-positive duration without creating a draft (%#)', async body => {
      expect((await POST(request(body))).status).toBe(400)
      expect(requirePermission).toHaveBeenCalledWith('manageAudits')
      expect(insert).not.toHaveBeenCalled()
    },
  )
  it('saves the intended instant, including summer time, and returns the new schedule', async () => {
    const response = await POST(request(JSON.stringify(form)))
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ schedule: { id: 'test' } })
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      scheduled_at: '2027-07-05T12:30:00.000Z',
      due_at: '2027-07-05T14:30:00.000Z',
      assigned_auditor_user_id: form.auditorId, store_id: form.storeId, template_id: form.templateId,
    }))
  })
})
