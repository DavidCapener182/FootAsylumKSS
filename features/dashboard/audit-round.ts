import { isWarehouseAuditRow } from '@/components/audit/audit-table-helpers'
import { isNewStoreFirstAudit } from '@/lib/audit/new-store-applicability'
import { latestAuditForRevisit } from '@/lib/audit/revisit-follow-up'
import { availableForRoute, defaultPlanningYear, type PlanningStore } from '@/lib/route-planning-round'
import { hasOutstandingBooking } from '@/lib/route-planning-store-eligibility'

type Store = PlanningStore & {
  id: string
  store_name: string
  store_code: string | null
  compliance_audit_1_date: string | null
  compliance_audit_1_overall_pct: number | null
  compliance_audit_1_pdf_path: string | null
}

// The new outlet has a different id from the closed Swindon store. A booking
// or recorded visit brings it into the round without changing its FRA status.
const SWINDON_OUTLET = '6a381e68-0be1-4f78-9cf1-a6dd9db3a870'

export function dashboardAuditRound<T extends Store>(stores: T[], today: string) {
  const year = defaultPlanningYear(stores, today)
  const current = Number(today.slice(0, 4))
  const inYear = (date?: string | null) => date?.startsWith(`${year}-`) === true
  const status = stores.map(store => {
    const first = inYear(store.compliance_audit_1_date) &&
      (store.compliance_audit_1_overall_pct !== null || isWarehouseAuditRow(store))
    const second = inYear(store.compliance_audit_2_date) &&
      (store.compliance_audit_2_overall_pct !== null || isWarehouseAuditRow(store))
    const planned = inYear(store.compliance_audit_2_planned_date) && hasOutstandingBooking(store)
    const awaitingOpening = store.id === SWINDON_OUTLET && year <= 2027 && !planned &&
      !store.compliance_audit_1_date && !store.compliance_audit_2_date
    const exempt = inYear(store.compliance_audit_2_date) && isNewStoreFirstAudit(store)
    const needsFirst = !awaitingOpening && !exempt && !first && !second
    const needsSecond = first && !second
    const nextPlanned = planned && (!first || store.compliance_audit_2_planned_date! > store.compliance_audit_1_date!)
    return { store, first, second, awaitingOpening, exempt, needsFirst, needsSecond, nextPlanned,
      currentAudit: inYear(latestAuditForRevisit(store)?.date) }
  })
  const awaitingOpening = status.filter(row => row.awaitingOpening).map(row => row.store.store_name)
  const firstAuditsNotRequired = status.filter(row => row.exempt).length
  const firstAuditsRequired = stores.length - firstAuditsNotRequired - awaitingOpening.length
  const firstUnplanned = status.filter(row => row.needsFirst && !row.nextPlanned)
  const secondDue = status.filter(row => row.needsSecond)
  return {
    year,
    byId: new Map(status.map(row => [row.store.id, row])),
    awaitingOpening,
    firstAuditsRequired,
    firstAuditsNotRequired,
    firstAuditsComplete: status.filter(row => row.first).length,
    secondAuditsComplete: status.filter(row => row.second).length,
    noAuditStartedCount: status.filter(row => row.needsFirst).length,
    firstAuditUnplannedCount: firstUnplanned.length,
    firstAuditAvailableCount: firstUnplanned.filter(row => availableForRoute(row.store, year, current)).length,
    storesNeedingSecondVisit: secondDue.map(row => row.store),
    secondAuditPlanned: secondDue.filter(row => row.nextPlanned).length,
  }
}
