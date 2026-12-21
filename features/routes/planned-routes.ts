import { MULTI_AREA_REGION } from '@/lib/areas'
import type { PlanningStore } from '@/lib/route-planning-round'
import { hasOutstandingBooking } from '@/lib/route-planning-store-eligibility'

type BookedStore = PlanningStore & {
  compliance_audit_2_assigned_manager_user_id: string | null
  region: string | null
}

export function getPlannedRouteGroupKey(plannedDate: string, managerId: string | null | undefined) {
  return `${plannedDate || 'undated'}-${managerId || 'unassigned'}`
}

export function groupPlannedRoutes<T extends BookedStore>(stores: T[], year: number) {
  const groups = new Map<string, { plannedDate: string; managerId: string | null; stores: T[] }>()
  for (const store of stores) {
    const plannedDate = store.compliance_audit_2_planned_date
    if (!plannedDate?.startsWith(`${year}-`) || !hasOutstandingBooking(store)) continue
    const managerId = store.compliance_audit_2_assigned_manager_user_id
    const key = getPlannedRouteGroupKey(plannedDate, managerId)
    const group = groups.get(key) || { plannedDate, managerId, stores: [] as T[] }
    group.stores.push(store)
    groups.set(key, group)
  }

  return Array.from(groups, ([_groupKey, group]) => {
    const regions = new Set(group.stores.map(store => store.region).filter(Boolean))
    const region = regions.size > 1 ? MULTI_AREA_REGION : Array.from(regions)[0] || null
    return { ...group, _groupKey, region }
  })
}

type ScheduledItem = {
  manager_user_id: string
  planned_date: string
  region: string | null
  title: string
  start_time: string
}
export type RouteExtras = Record<string, Pick<ScheduledItem, 'title' | 'start_time'>[]>

export function routeExtrasForGroups(groups: ReturnType<typeof groupPlannedRoutes>, rows: ScheduledItem[]): RouteExtras {
  const regions = new Map(groups.map(group => [group._groupKey, group.region]))
  const extras: RouteExtras = {}
  for (const row of rows) {
    const key = getPlannedRouteGroupKey(row.planned_date, row.manager_user_id)
    if (!regions.has(key) || regions.get(key) !== row.region) continue
    const items = extras[key] ?? (extras[key] = [])
    items.push({ title: row.title, start_time: row.start_time.slice(0, 5) })
  }
  return extras
}
