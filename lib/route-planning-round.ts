import { latestAuditForRevisit } from '@/lib/audit/revisit-follow-up'
import {
  canPlanAuditInYear,
  hasOutstandingBooking,
  requiresAuditRevisit,
  type RoutePlanningAuditStatus,
} from '@/lib/route-planning-store-eligibility'

export type PlanningStore = RoutePlanningAuditStatus & {
  compliance_audit_2_planned_date: string | null
}

export function planningToday(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' })
}

// Once the remaining routes are all for next year, open that round directly.
// Explicit year links from the tracker still take priority.
export function defaultPlanningYear(stores: PlanningStore[], today: string, requested?: string) {
  const current = Number(today.slice(0, 4))
  if (requested === String(current) || requested === String(current + 1)) return Number(requested)
  const bookings = stores.filter(hasOutstandingBooking)
  if (bookings.some((store) => store.compliance_audit_2_planned_date!.startsWith(`${current}-`))) return current
  return bookings.some((store) => store.compliance_audit_2_planned_date!.startsWith(`${current + 1}-`))
    ? current + 1
    : current
}

export function revisitInYear(store: PlanningStore, year: number) {
  return latestAuditForRevisit(store)?.date?.startsWith(`${year}-`) === true && requiresAuditRevisit(store)
}

export function availableForRoute(store: PlanningStore, year: number, current: number) {
  return !hasOutstandingBooking(store) && canPlanAuditInYear(store, year, current)
}

export function validRouteDate(value: string, year: number, today: string) {
  return (
    value >= today &&
    value.startsWith(`${year}-`) &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}
