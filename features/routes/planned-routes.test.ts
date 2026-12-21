import { describe, expect, it, vi } from 'vitest'
import { MULTI_AREA_REGION } from '@/lib/areas'
import { groupPlannedRoutes, routeExtrasForGroups } from './planned-routes'
import { getRouteExtras, type RoutePlanningData } from './query-service'

const { from, order } = vi.hoisted(() => ({ from: vi.fn(), order: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({ from }) }))

const day = '2027-01-27'
function store(manager: string, region: string | null, date = day) {
  return {
    compliance_audit_2_planned_date: date, compliance_audit_2_assigned_manager_user_id: manager, region,
    compliance_audit_2_date: '2026-08-01', compliance_audit_2_overall_pct: 94,
  }
}
const stores = [store('one', 'North'), store('two', 'North'), store('two', 'South'), store('three', null)]
const extra = { manager_user_id: 'one', planned_date: day, region: 'North', title: 'Meeting', start_time: '12:45:00' }

describe('planned route summaries', () => {
  it('filters by manager, date and region even for mixed areas or unassigned regions', () => {
    const groups = groupPlannedRoutes([...stores, store('one', 'North', '2026-08-01')], 2027)
    expect(groups.map(group => group.stores.length)).toEqual([1, 2, 1])
    expect(routeExtrasForGroups(groups, [
      extra,
      { ...extra, manager_user_id: 'two', region: MULTI_AREA_REGION, title: 'Lunch' },
      { ...extra, manager_user_id: 'three', region: null, title: 'Travel' },
      { ...extra, manager_user_id: 'two' },
      { ...extra, manager_user_id: 'other' },
      { ...extra, planned_date: '2027-01-28' },
      { ...extra, region: 'South' },
    ])).toEqual({
      [day + '-one']: [{ title: 'Meeting', start_time: '12:45' }],
      [day + '-two']: [{ title: 'Lunch', start_time: '12:45' }],
      [day + '-three']: [{ title: 'Travel', start_time: '12:45' }],
    })
  })

  it('does not fetch extras for an empty round and makes one ordered request for busy dates', async () => {
    const query = { select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), order }
    from.mockReturnValue(query)
    order.mockResolvedValueOnce({ data: [extra], error: null })
    const rows = stores as RoutePlanningData['stores']
    await expect(getRouteExtras(rows, 2026)).resolves.toEqual({})
    expect(from).not.toHaveBeenCalled()
    await expect(getRouteExtras(rows, 2027)).resolves.toEqual({ [day + '-one']: [{ title: 'Meeting', start_time: '12:45' }] })
    expect(from).toHaveBeenCalledTimes(1)
    expect(query.in).toHaveBeenCalledWith('planned_date', [day])
    expect(query.in).toHaveBeenCalledWith('manager_user_id', ['one', 'two', 'three'])
    expect(order).toHaveBeenCalledWith('start_time')
    order.mockResolvedValueOnce({ data: null, error: { message: 'Unavailable' } })
    await expect(getRouteExtras(rows, 2027)).resolves.toBeNull()
  })
})
