import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import ClientActionsPage from './page'

vi.stubGlobal('React', React)
const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), actions: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireRole: mocks.requireRole }))
vi.mock('@/lib/client-audit-actions', () => ({ getClientAuditActions: mocks.actions }))

const profile = { role: 'area_manager', account_status: 'active' }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireRole.mockResolvedValue({ profile })
  mocks.actions.mockResolvedValue([])
})

it('defaults to current work and offers a separate history link when the queue is clear', async () => {
  const html = renderToStaticMarkup(await ClientActionsPage({}))
  expect(mocks.requireRole).toHaveBeenCalledWith(['area_manager'])
  expect(mocks.actions).toHaveBeenCalledWith(profile, 'current')
  expect(html).toContain('No current audit actions for your stores.')
  expect(html).toContain('href="/client-actions?view=history"')
  expect(html).toContain('href="/fra-action-plans"')
})

it('shows the recorded status and original due date in the read-only history view', async () => {
  mocks.actions.mockResolvedValue([{ id: 'sample', title: 'Sample finding', storeName: 'Sample store',
    status: 'open', priority: 'medium', source_audit_number: 2, source_audit_date: '2026-08-04', due_date: '2027-02-04' }])
  const html = renderToStaticMarkup(await ClientActionsPage({ searchParams: { view: 'history' } }))
  expect(mocks.actions).toHaveBeenCalledWith(profile, 'history')
  expect(html).toContain('Recorded status open')
  expect(html).toContain('Original due date 2027-02-04')
  expect(html).toContain('Audit 2 · 2026-08-04')
  expect(html).toContain('href="/client-actions"')
  expect(html).not.toContain('<form')
})
