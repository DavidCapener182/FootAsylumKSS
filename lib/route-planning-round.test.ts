import { describe, expect, it } from 'vitest'
import {
  availableForRoute,
  defaultPlanningYear,
  planningToday,
  revisitInYear,
  validRouteDate,
} from './route-planning-round'

const today = '2026-12-21'
const done = {
  id: 'test',
  compliance_audit_2_date: '2026-11-10',
  compliance_audit_2_planned_date: '2026-11-10',
  compliance_audit_2_overall_pct: 91,
  compliance_audit_2_pdf_path: 'original.pdf',
  audit_revisit_follow_up: { status: 'available' as const, originals: [] },
}
const failed = { ...done, compliance_audit_2_overall_pct: 72, compliance_audit_2_planned_date: null }
const booked = { ...done, compliance_audit_2_planned_date: '2027-02-02' }

describe('shared planning rounds', () => {
  it('opens the next round when all outstanding bookings are for it and respects explicit links', () => {
    expect(defaultPlanningYear([done, booked, failed], today)).toBe(2027)
    expect(defaultPlanningYear([booked], today, '2026')).toBe(2026)
    expect(defaultPlanningYear([booked], today, '2028')).toBe(2027)
    expect(defaultPlanningYear([booked, { ...done, compliance_audit_2_planned_date: '2026-12-19' }], today)).toBe(
      2026,
    )
    expect(defaultPlanningYear([], today)).toBe(2026)
    expect(defaultPlanningYear([booked], '2027-01-01')).toBe(2027)
  })
  it('offers a completed store with a spent booking, protects unconsumed bookings and keeps incomplete pairs out', () => {
    expect(availableForRoute(done, 2027, 2026)).toBe(true)
    expect(availableForRoute(booked, 2027, 2026)).toBe(false)
    expect(availableForRoute({ ...done, compliance_audit_2_overall_pct: null }, 2027, 2026)).toBe(false)
    expect(availableForRoute({ ...failed, compliance_audit_2_planned_date: '2026-11-10' }, 2027, 2026)).toBe(false)
  })
  it.each(['WH003', 'WH004'])('opens %s for the 2027 round without changing prior visits', store_code => {
    const warehouse = {
      store_code, compliance_audit_1_date: '2026-05-07', compliance_audit_1_overall_pct: null,
      compliance_audit_2_date: null, compliance_audit_2_overall_pct: null, compliance_audit_2_planned_date: null,
    }
    expect(availableForRoute(warehouse, 2027, 2026)).toBe(true)
    expect(availableForRoute({ ...warehouse, compliance_audit_2_planned_date: '2027-03-23' }, 2027, 2026)).toBe(false)
    expect(availableForRoute({ ...warehouse, store_code: 'S0123' }, 2027, 2026)).toBe(false)
    expect(availableForRoute({ ...warehouse, compliance_audit_1_date: null }, 2027, 2026)).toBe(false)
    expect(availableForRoute({ ...warehouse, compliance_audit_1_date: '2027-05-07' }, 2028, 2027)).toBe(false)
    expect(warehouse.compliance_audit_2_date).toBeNull()
  })
  it('shows only the selected year’s revisits without resetting scores or hiding a later failure', () => {
    expect(revisitInYear(failed, 2026)).toBe(true)
    expect(revisitInYear(failed, 2027)).toBe(false)
    const latest = { ...failed, compliance_audit_3_date: '2027-02-01', compliance_audit_3_overall_pct: 75 }
    expect(revisitInYear(latest, 2027)).toBe(false)
    expect(revisitInYear({ ...latest, compliance_audit_3_overall_pct: 74.99 }, 2027)).toBe(true)
    expect(availableForRoute(failed, 2027, 2026)).toBe(true)
  })
  it('validates UK dates including the first day of a new round', () => {
    expect(planningToday(new Date('2026-06-01T23:30:00Z'))).toBe('2026-06-02')
    expect(validRouteDate('2027-01-01', 2027, today)).toBe(true)
    expect(validRouteDate('2027-02-29', 2027, today)).toBe(false)
    expect(validRouteDate('2026-12-22', 2027, today)).toBe(false)
    expect(validRouteDate('2026-12-19', 2026, today)).toBe(false)
  })
})
