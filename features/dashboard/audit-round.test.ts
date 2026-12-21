import { describe, expect, it } from 'vitest'
import { dashboardAuditRound } from './audit-round'

const previous = {
  id: 'one', store_code: 'S0001', store_name: 'Store',
  compliance_audit_1_date: '2026-01-02', compliance_audit_1_overall_pct: 90,
  compliance_audit_1_pdf_path: 'first.pdf', compliance_audit_2_date: '2026-09-01',
  compliance_audit_2_overall_pct: 94, compliance_audit_2_planned_date: '2027-01-08',
}

describe('yearly audit progress', () => {
  it('starts at zero and only counts a second booking after the new first visit', () => {
    const next = { ...previous, compliance_audit_1_date: '2027-01-08' }
    const today = '2027-01-09'
    expect(dashboardAuditRound([previous], '2026-12-21')).toMatchObject({
      year: 2027, firstAuditsComplete: 0, firstAuditUnplannedCount: 0,
      storesNeedingSecondVisit: [], secondAuditsComplete: 0,
    })
    expect(dashboardAuditRound([next], today)).toMatchObject({
      firstAuditsComplete: 1, secondAuditsComplete: 0, secondAuditPlanned: 0,
      storesNeedingSecondVisit: [next],
    })
    expect(dashboardAuditRound([{ ...next, compliance_audit_2_planned_date: '2027-07-01' }], today).secondAuditPlanned).toBe(1)
    expect(dashboardAuditRound([{ ...next, compliance_audit_2_date: '2027-07-01' }], '2027-07-02'))
      .toMatchObject({ firstAuditsComplete: 1, secondAuditsComplete: 1, storesNeedingSecondVisit: [] })
  })

  it('keeps unscored retail entries incomplete and counts dated warehouse visits', () => {
    const partial = { ...previous, compliance_audit_1_date: '2027-01-02', compliance_audit_1_overall_pct: null }
    const warehouse = { ...partial, id: 'other', store_code: 'WH004' }
    expect(dashboardAuditRound([partial, warehouse], '2027-01-04')).toMatchObject({
      firstAuditsComplete: 1, firstAuditsRequired: 2, storesNeedingSecondVisit: [warehouse],
    })
  })

  it('brings the outlet into the first round once booked, independently of similarly named sites', () => {
    const unopened = { ...previous, id: '6a381e68-0be1-4f78-9cf1-a6dd9db3a870', store_name: 'Swindon Outlet',
      compliance_audit_1_date: null, compliance_audit_2_date: null, compliance_audit_1_overall_pct: null,
      compliance_audit_2_overall_pct: null, compliance_audit_2_planned_date: null }
    const other = { ...unopened, id: 'another' }
    expect(dashboardAuditRound([unopened, other], '2027-01-01').firstAuditsRequired).toBe(1)
    const booked = { ...unopened, compliance_audit_2_planned_date: '2027-05-01' }
    expect(dashboardAuditRound([booked, other], '2027-01-01')).toMatchObject({
      firstAuditsRequired: 2, firstAuditUnplannedCount: 1, awaitingOpening: [],
    })
  })
})
