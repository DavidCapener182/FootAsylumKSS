import React from 'react'
import { afterAll, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { KpiGrid } from './kpi-grid'
import { NeedsAttentionSection } from './needs-attention-section'
import { ComplianceProgressPanel } from './compliance-progress-panel'

vi.stubGlobal('React', React)
afterAll(() => { vi.unstubAllGlobals() })

it('uses the applicable denominator in dashboard copy and both percentage displays', () => {
  const data = {auditStats: {totalStores: 69, firstAuditsRequired: 67, firstAuditsNotRequired: 2, firstAuditsComplete: 67}}
  const overview = renderToStaticMarkup(<KpiGrid data={data} />)
  const progress = renderToStaticMarkup(<ComplianceProgressPanel data={data} />)
  expect(overview).toContain('69 active stores')
  expect(overview).toContain('67 of 67 required first audits complete.')
  expect(overview).toContain('2 new stores · Audit 1 not required.')
  expect(overview).toContain('100% of required first audits complete')
  expect(progress).toContain('(100%)')
  expect(progress).toContain('2 new stores excluded from Audit 1 requirements.')
})

it('opens the same year and separates the opening, first visits and current FRA figures', () => {
  const data = {
    auditStats: { year: 2027, totalStores: 70, firstAuditsRequired: 69, firstAuditsComplete: 0, awaitingOpening: ['Swindon Outlet'] },
    fraStats: { inDateCoveragePercentage: 98.57 },
    complianceTracking: { plannedRoutesCount: 57, firstAuditUnplannedCount: 12, secondAuditUnplannedCount: 0 },
  }
  const overview = renderToStaticMarkup(<KpiGrid data={data} />)
  const next = renderToStaticMarkup(<NeedsAttentionSection data={data} canPlan />)
  expect(overview).toContain('2027 AUDITS')
  expect(overview).toContain('0 of 69 required first audits complete.')
  expect(overview).toContain('Swindon Outlet · Awaiting opening.')
  expect(overview).toContain('/audit-tracker?year=2027')
  expect(overview).toContain('98.57%')
  expect(overview).toContain('>57<')
  expect(overview).not.toContain('this month')
  expect(next).toContain('First audits to schedule')
  expect(next).toContain('/route-planning?year=2027')
  expect(next).not.toContain('Second audits to schedule')
})
