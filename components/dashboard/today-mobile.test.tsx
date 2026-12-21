import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { TodayMobile } from './today-mobile'

vi.mock('@/components/offline/offline-status', () => ({ OfflineStatus: () => null }))

const teamRoute = { key: 'andy-route', plannedDate: '2026-09-08', stores: [{ name: 'Southampton' }] }
const personalRoute = { key: 'david-route', plannedDate: '2026-09-16', stores: [{ name: 'Braehead' }] }

describe('mobile next route', () => {
  it('renders the signed-in user’s visit instead of the first team visit', () => {
    const html = renderToStaticMarkup(<TodayMobile profileName="David Capener" data={{ plannedRoutes: [teamRoute, personalRoute], personalPlannedRoutes: [personalRoute] }} />)
    expect(html).toContain('Braehead')
    expect(html).not.toContain('Southampton')
  })

  it('shows an unassigned-to-you empty state without falling back to team visits', () => {
    const html = renderToStaticMarkup(<TodayMobile profileName="David" data={{ plannedRoutes: [teamRoute] }} />)
    expect(html).toContain('No upcoming visits assigned to you.')
    expect(html).not.toContain('Southampton')
  })
})
import React from 'react'

it('opens the selected year, and only advertises visit tools to roles that can use them', () => {
  const data = {
    auditStats: { year: 2027, firstAuditsRequired: 69, firstAuditsComplete: 0 },
    complianceTracking: { plannedRoutesCount: 57 },
    personalPlannedRoutes: [personalRoute],
  }
  const admin = renderToStaticMarkup(<TodayMobile userRole="admin" data={data} />)
  expect(admin).toContain('/audit-tracker?year=2027')
  expect(admin).toContain('/route-planning?year=2027')
  expect(admin).toContain('57 planned visits')
  expect(admin).toContain('/audit-studio')
  const ops = renderToStaticMarkup(<TodayMobile userRole="ops" data={data} />)
  expect(ops).toContain('href="/audit-studio"')
  expect(ops).toContain('Start visit')
  const readOnly = renderToStaticMarkup(<TodayMobile userRole="readonly" data={data} />)
  expect(readOnly).toContain('/audit-tracker?year=2027')
  expect(readOnly).not.toContain('/audit-studio')
  expect(readOnly).not.toContain('/route-planning')
  expect(readOnly).not.toContain('/incidents/new')
})
