import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const routeRows = [
  { id: 'southampton', store_name: 'Southampton', managerId: 'andy', date: '2026-09-08' },
  { id: 'braehead', store_name: 'Braehead', managerId: 'david', date: '2026-09-16' },
  { id: 'unassigned', store_name: 'Unassigned visit', managerId: null, date: '2026-09-09' },
].map((row) => ({
  id: row.id, store_name: row.store_name, store_code: null as string | null, region: 'Test region',
  compliance_audit_2_planned_date: row.date,
  compliance_audit_2_assigned_manager_user_id: row.managerId,
}))
type StoreFixture = Omit<(typeof routeRows)[number], 'compliance_audit_2_planned_date'> & {
  is_active: boolean
  compliance_audit_1_date: string | null
  compliance_audit_1_pdf_path: string | null
  compliance_audit_1_overall_pct: number | null
  compliance_audit_2_date: string | null
  compliance_audit_2_overall_pct: number | null
  fire_risk_assessment_date: string | null
  compliance_audit_2_planned_date: string | null
}
const stores: StoreFixture[] = routeRows.map((row) => ({
  ...row, is_active: true, compliance_audit_1_date: '2026-01-01',
  compliance_audit_1_pdf_path: null, compliance_audit_1_overall_pct: 90, compliance_audit_2_date: null,
  compliance_audit_2_overall_pct: null, fire_risk_assessment_date: '2026-01-01',
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ from: (table: string) => ({ select: (columns: string) => {
    const data = table === 'fa_stores'
      ? columns.includes('compliance_audit_2_assigned_manager_user_id') ? routeRows : stores
      : []
    const query: Record<string, unknown> = {
      then: (resolve: (result: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve),
    }
    for (const method of ['eq', 'not', 'gte', 'order', 'limit']) query[method] = () => query
    return query
  } }) }),
}))
vi.mock('@/lib/observability', () => ({ observeQuery: (_name: string, operation: () => unknown) => operation() }))

import { getDashboardData } from './query-service'

beforeEach(() => { vi.useFakeTimers().setSystemTime(new Date('2026-09-01T12:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('personal dashboard routes', () => {
  it('keeps Andy’s earlier visit out of David’s next-route data while retaining the team schedule', async () => {
    const result = await getDashboardData('david')
    expect(result.personalPlannedRoutes?.map((route) => route.key)).toEqual(['braehead'])
    expect(result.plannedRoutes).toHaveLength(3)
    expect((await getDashboardData('andy')).personalPlannedRoutes?.map((route) => route.key)).toEqual(['southampton'])
  })

  it('does not substitute another manager or an unassigned visit when the user has no route', async () => {
    expect((await getDashboardData('no-assigned-visits')).personalPlannedRoutes).toEqual([])
  })
})


describe('first-audit completion requirements', () => {
  it('excludes new stores, counts completed unscored warehouses and retains genuine gaps', async () => {
    const original = stores.length
    const base = stores[0]
    stores.push(
      ...['76c6774f-4dab-452e-81a9-a1fcea8f29d8', '56d176db-bc7c-4f60-b04c-a40cefa89c62'].map(id => ({...base, id,
        compliance_audit_1_date: null, compliance_audit_1_overall_pct: null,
        compliance_audit_2_date: '2026-08-13', compliance_audit_2_overall_pct: 80})),
      ...['Heywood', 'Middleton'].map(store_name => ({...base, id: store_name, store_name, compliance_audit_1_overall_pct: null})),
    )
    try {
      const stats = (await getDashboardData('david')).auditStats
      expect(stats).toMatchObject({totalStores: 7, firstAuditsRequired: 5, firstAuditsNotRequired: 2, firstAuditsComplete: 5, firstAuditPercentage: 100})
      stores.push({...base, id: 'genuinely-missing', compliance_audit_1_date: null, compliance_audit_1_overall_pct: null})
      expect((await getDashboardData('david')).auditStats).toMatchObject({firstAuditsRequired: 6, firstAuditsComplete: 5, firstAuditPercentage: 83.33})
    } finally { stores.splice(original) }
  })
})


describe('dashboard audit year', () => {
  it('counts the new round, retains bookings and FRA coverage and leaves prior results intact', async () => {
    vi.setSystemTime(new Date('2026-12-21T16:00:00Z'))
    const originalStores = stores.slice()
    const originalRoutes = routeRows.slice()
    const booking = { ...routeRows[0], compliance_audit_2_planned_date: '2027-01-15' }
    const base = { ...stores[0], ...booking, fire_risk_assessment_date: '2026-11-01' }
    const old = { ...base, compliance_audit_2_date: '2026-08-04', compliance_audit_2_overall_pct: 72 }
    const warehouse = { ...base, id: 'warehouse', store_name: 'Heywood', store_code: 'WH003',
      compliance_audit_1_overall_pct: null, compliance_audit_2_planned_date: null }
    const unopened = { ...base, id: '6a381e68-0be1-4f78-9cf1-a6dd9db3a870', store_name: 'Swindon Outlet',
      compliance_audit_1_date: null, compliance_audit_1_overall_pct: null,
      compliance_audit_2_planned_date: null, fire_risk_assessment_date: null }
    const formerExemption = { ...unopened, id: '56d176db-bc7c-4f60-b04c-a40cefa89c62', store_name: 'Merthyr Tydfil',
      compliance_audit_2_date: '2026-07-01', compliance_audit_2_overall_pct: 85, fire_risk_assessment_date: '2026-10-01' }
    try {
      stores.splice(0, stores.length, old, warehouse, unopened, formerExemption)
      routeRows.splice(0, routeRows.length, booking)
      const result = await getDashboardData('andy')
      expect(result.auditStats).toMatchObject({ year: 2027, totalStores: 4, firstAuditsRequired: 3, firstAuditsComplete: 0,
        firstAuditPercentage: 0, secondAuditsComplete: 0, firstAuditsNotRequired: 0, awaitingOpening: ['Swindon Outlet'] })
      expect(result.complianceTracking).toMatchObject({ firstAuditUnplannedCount: 2, firstAuditAvailableCount: 2, awaitingSecondAuditCount: 0,
        secondAuditUnplannedCount: 0, secondAuditPlannedCount: 0, plannedRoutesCount: 1 })
      expect(result.plannedRoutes?.[0]).toMatchObject({ plannedDate: '2027-01-15' })
      expect(result.personalPlannedRoutes).toEqual(result.plannedRoutes)
      expect(result.storesNeedingSecondVisit).toEqual([])
      expect(result.fraStats).toMatchObject({ inDate: 3, inDateCoveragePercentage: 75, required: 1 })
      expect(result.complianceForecast?.stores).toEqual(expect.arrayContaining([
        expect.objectContaining({ storeId: old.id, auditRevisitRequired: false, audit1Complete: false, audit2Complete: false }),
        expect.objectContaining({ storeId: unopened.id, awaitingOpening: true }),
      ]))
      expect(old.compliance_audit_2_overall_pct).toBe(72)
      expect(warehouse.compliance_audit_1_date).toBe('2026-01-01')
    } finally {
      stores.splice(0, stores.length, ...originalStores)
      routeRows.splice(0, routeRows.length, ...originalRoutes)
    }
  })
})
