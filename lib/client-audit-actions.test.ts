import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ stores: vi.fn(), from: vi.fn(), filter: vi.fn(), rows: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/client-documents', () => ({ getClientDocumentStores: mocks.stores }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: () => ({
  from: mocks.from,
}) }))
beforeEach(() => {
  vi.clearAllMocks()
  mocks.from.mockReturnValue({ select: () => ({ in: mocks.filter }) })
  mocks.stores.mockResolvedValue([{ id: 'own-store', store_name: 'Own Store', store_code: 'S0001' }])
  mocks.filter.mockReturnValue({ order: mocks.rows })
  mocks.rows.mockResolvedValue({ data: [{ id: 'own', store_id: 'own-store' }, { id: 'other', store_id: 'other-store' }], error: null })
})
it('filters the database query and returned rows to granted stores', async () => {
  const { getClientAuditActions } = await import('./client-audit-actions')
  const result = await getClientAuditActions({ role: 'area_manager', account_status: 'active' } as any)
  expect(mocks.from).toHaveBeenCalledWith('fa_current_store_actions')
  expect(mocks.filter).toHaveBeenCalledWith('store_id', ['own-store'])
  expect(result.map(row => row.id)).toEqual(['own'])
})
it('keeps expired findings with future due dates in History and new findings in Current', async () => {
  const { getClientAuditActions } = await import('./client-audit-actions')
  const profile = { role: 'area_manager', account_status: 'active' } as const
  const old = { id: 'old', store_id: 'own-store', status: 'open', source_audit_date: '2026-08-04',
    due_date: '2027-02-04', active_until: '2026-12-25' }
  const current = { ...old, id: 'new', source_audit_date: '2027-01-05', active_until: null }
  mocks.rows.mockResolvedValue({ data: [old, current, { ...old, id: 'outside', store_id: 'other-store' },
    { ...current, id: 'done', status: 'complete' }, { ...current, id: 'cancelled', status: 'cancelled' }], error: null })
  try {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'))
    const active = await getClientAuditActions(profile as any)
    expect(active.map(row => row.id)).toEqual(['new'])
    const history = await getClientAuditActions(profile as any, 'history')
    expect(mocks.from).toHaveBeenLastCalledWith('fa_store_actions')
    expect(mocks.filter).toHaveBeenLastCalledWith('store_id', ['own-store'])
    expect(history.map(row => row.id)).toEqual(['old', 'done', 'cancelled'])
    expect(history[0].status).toBe('open')
  } finally {
    vi.useRealTimers()
  }
})
it('does not query actions for an inactive user or an empty scope', async () => {
  const { getClientAuditActions } = await import('./client-audit-actions')
  expect(await getClientAuditActions({ role: 'area_manager', account_status: 'suspended' } as any)).toEqual([])
  expect(await getClientAuditActions({ role: 'client_admin', account_status: 'active' } as any, 'history')).toEqual([])
  mocks.stores.mockResolvedValue([])
  expect(await getClientAuditActions({ role: 'area_manager', account_status: 'active' } as any)).toEqual([])
  expect(mocks.from).not.toHaveBeenCalled()
})
