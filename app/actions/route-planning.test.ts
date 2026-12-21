import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bookRoute } from './route-planning'
const { data, permission } = vi.hoisted(() => ({ data: vi.fn(), permission: vi.fn() }))
vi.mock('@/lib/permissions', () => ({ requirePermission: permission }))
vi.mock('@/features/routes/query-service', () => ({ getRoutePlanningData: data }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const year = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/London' }).slice(0, 4))
const date = `${year + 1}-02-12`
const managerId = 'e317db9a-a054-4bc8-a167-76b247c1b82f'
const free = {
  id: '99999999-2222-4111-8111-111111111111',
  store_name: 'Example',
  compliance_audit_2_date: `${year}-01-01`,
  compliance_audit_2_overall_pct: 95,
  compliance_audit_2_planned_date: null,
  route_sequence: null,
}
const booked = {
  ...free,
  id: '99999999-3333-4111-8111-111111111111',
  store_name: 'Booked',
  compliance_audit_2_assigned_manager_user_id: managerId,
  compliance_audit_2_planned_date: date,
  route_sequence: 2,
}
const state = (stores: unknown[]) => data.mockResolvedValue({ profiles: [{ id: managerId }], stores })
const query = {
  from: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
}
beforeEach(() => {
  vi.clearAllMocks()
  state([free, booked])
  permission.mockResolvedValue({ supabase: query })
  query.maybeSingle.mockResolvedValue({ data: { id: free.id }, error: null })
})
describe('shared route bookings', () => {
  it('refuses a changed route before saving any stops', async () => {
    expect((await bookRoute([free.id, booked.id], managerId, date)).error).toContain('no longer available')
    expect(query.update).not.toHaveBeenCalled()
  })
  it('guards an empty date and appends stops after the existing route', async () => {
    expect(await bookRoute([free.id], managerId, date)).toEqual({ success: true })
    expect(permission).toHaveBeenCalledWith('manageRoutePlanning')
    expect(query.is).toHaveBeenCalledWith('compliance_audit_2_planned_date', null)
    expect(query.update).toHaveBeenCalledWith({
      compliance_audit_2_assigned_manager_user_id: managerId,
      compliance_audit_2_planned_date: date,
      route_sequence: 3,
    })
  })
  it('can reuse a spent date, but reports a concurrent booking instead of overwriting it', async () => {
    state([{ ...free, compliance_audit_2_planned_date: free.compliance_audit_2_date }])
    query.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect((await bookRoute([free.id], managerId, date)).error).toContain('Booked 0 of 1')
    expect(query.eq).toHaveBeenCalledWith('compliance_audit_2_planned_date', free.compliance_audit_2_date)
  })
  it('rejects repeated stores and dates beyond the planning window', async () => {
    expect((await bookRoute([free.id, free.id], managerId, date)).error).toBeTruthy()
    expect((await bookRoute([free.id], managerId, `${year + 2}-02-12`)).error).toBeTruthy()
    expect(query.update).not.toHaveBeenCalled()
  })
})

it('allows both 2027 warehouse bookings without updating any 2026 result', async () => {
  vi.useFakeTimers().setSystemTime(new Date('2026-12-21T12:00:00Z'))
  try {
    const sites = [free.id, booked.id].map((id, index) => ({
      id, store_code: ['WH003', 'WH004'][index], compliance_audit_1_date: '2026-05-07',
      compliance_audit_1_overall_pct: null, compliance_audit_2_date: null,
      compliance_audit_2_overall_pct: null, compliance_audit_2_planned_date: null,
    }))
    state(sites)
    expect(await bookRoute(sites.map(site => site.id), managerId, '2027-01-14')).toEqual({ success: true })
    expect(query.update).toHaveBeenCalledTimes(2)
    for (const [index, [changes]] of query.update.mock.calls.entries()) {
      expect(changes).toEqual({
        compliance_audit_2_assigned_manager_user_id: managerId,
        compliance_audit_2_planned_date: '2027-01-14',
        route_sequence: index + 1,
      })
    }
  } finally {
    vi.useRealTimers()
  }
})
