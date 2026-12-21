import { groupPlannedRoutes, routeExtrasForGroups, type RouteExtras } from './planned-routes'
import { loadAuditRevisitFollowUps } from '@/lib/audit/revisit-follow-up-server'
import type { AuditRevisitFollowUp } from '@/lib/audit/revisit-follow-up'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { applyStoreCoordinateOverride, shouldAlwaysIncludeStore, shouldHideStore } from '@/lib/store-normalization'

const managerSchema = z.object({
  id: z.string().uuid(), full_name: z.string().nullable(), home_address: z.string().nullable(),
  home_latitude: z.number().nullable(), home_longitude: z.number().nullable(),
}).nullable()

const routeStoreSchema = z.object({
  id: z.string().uuid(), is_active: z.boolean(), store_code: z.string().nullable(), store_name: z.string(),
  address_line_1: z.string().nullable(), city: z.string().nullable(), postcode: z.string().nullable(), region: z.string().nullable(), reporting_area: z.string().nullable(),
  latitude: z.number().nullable(), longitude: z.number().nullable(), compliance_audit_1_date: z.string().nullable(),
  compliance_audit_1_overall_pct: z.number().nullable(), compliance_audit_2_date: z.string().nullable(), compliance_audit_2_overall_pct: z.number().nullable(),
  compliance_audit_1_pdf_path: z.string().nullable().optional(), compliance_audit_2_pdf_path: z.string().nullable().optional(),
  compliance_audit_3_date: z.string().nullable().optional(), compliance_audit_3_overall_pct: z.number().nullable().optional(), compliance_audit_3_pdf_path: z.string().nullable().optional(),
  compliance_audit_2_planned_date: z.string().nullable(), compliance_audit_2_assigned_manager_user_id: z.string().nullable(),
  route_sequence: z.number().int().nullable(), assigned_manager: z.union([managerSchema, z.array(managerSchema)]),
})

const profileSchema = managerSchema.unwrap().extend({ role: z.enum(['admin', 'ops']) })
export type RoutePlanningData = {
  stores: Array<Omit<z.infer<typeof routeStoreSchema>, 'assigned_manager' | 'is_active'> & { assigned_manager: z.infer<typeof managerSchema>; audit_revisit_follow_up?: AuditRevisitFollowUp }>
  profiles: Array<Omit<z.infer<typeof profileSchema>, 'role'>>
}

export function presentRoutePlanningData(storeRows: unknown[], profileRows: unknown[], followUps: Record<string, AuditRevisitFollowUp> = {}): RoutePlanningData {
  const stores = z.array(routeStoreSchema).parse(storeRows).map(store => ({ ...store, audit_revisit_follow_up: followUps[store.id] }))
  const profiles = z.array(profileSchema).parse(profileRows)
  const visibleStores = stores
    .map((store) => applyStoreCoordinateOverride(store))
    .filter((store) => {
      if (!store.is_active && !shouldAlwaysIncludeStore(store)) return false
      if (shouldHideStore(store)) return false
      return true
    })
    .map(({ is_active: _isActive, ...store }) => ({
      ...store,
      assigned_manager: Array.isArray(store.assigned_manager) ? store.assigned_manager[0] || null : store.assigned_manager,
    }))

  return { stores: visibleStores, profiles: profiles.map(({ role: _role, ...profile }) => profile) }
}

export async function getRoutePlanningData(): Promise<RoutePlanningData> {
  const supabase = createClient()
  const [storesResult, profilesResult] = await Promise.all([
    supabase.from('fa_stores').select(`id, is_active, store_code, store_name, address_line_1, city, postcode, region, reporting_area,
      latitude, longitude, compliance_audit_1_date, compliance_audit_1_overall_pct, compliance_audit_2_date, compliance_audit_2_overall_pct, compliance_audit_1_pdf_path, compliance_audit_2_pdf_path,
      compliance_audit_3_date, compliance_audit_3_overall_pct, compliance_audit_3_pdf_path, compliance_audit_2_planned_date, compliance_audit_2_assigned_manager_user_id, route_sequence,
      assigned_manager:fa_profiles!fa_stores_compliance_audit_2_assigned_manager_user_id_fkey(id, full_name, home_address, home_latitude, home_longitude)`)
      .order('store_name', { ascending: true }),
    supabase.from('fa_profiles').select('id, full_name, home_address, home_latitude, home_longitude, role')
      .in('role', ['ops', 'admin']).order('full_name', { ascending: true }),
  ])
  if (storesResult.error) throw new Error(`Unable to load route-planning stores: ${storesResult.error.message}`)
  if (profilesResult.error) throw new Error(`Unable to load route-planning managers: ${profilesResult.error.message}`)
  const followUps = await loadAuditRevisitFollowUps(storesResult.data || [])
  return presentRoutePlanningData(storesResult.data || [], profilesResult.data || [], followUps)
}

// Only the planner page needs these summaries. Avoid queueing one browser
// request per route on every refresh, and keep booking validation independent.
export async function getRouteExtras(stores: RoutePlanningData['stores'], year: number): Promise<RouteExtras | null> {
  const groups = groupPlannedRoutes(stores, year).filter(group => group.managerId)
  if (!groups.length) return {}
  const dates = Array.from(new Set(groups.map(group => group.plannedDate)))
  const managers = Array.from(new Set(groups.map(group => group.managerId!)))
  const { data, error } = await createClient()
    .from('fa_route_operational_items')
    .select('manager_user_id, planned_date, region, title, start_time')
    .in('planned_date', dates)
    .in('manager_user_id', managers)
    .order('start_time')
  return error ? null : routeExtrasForGroups(groups, data || [])
}
