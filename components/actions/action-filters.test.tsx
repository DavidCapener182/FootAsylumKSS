import React, { type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { actionFilters, type ActionSearch } from '@/features/actions/filters'
import { ActionFilterBar } from './action-filters'

vi.stubGlobal('React', React)
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
// Keep the drawer's form in the server-rendered markup for these checks.
vi.mock('@/components/ui/sheet', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/ui/sheet')>()),
  SheetContent: ({ children }: { children: ReactNode }) => children,
}))

function renderBar(params: ActionSearch) {
  const filters = actionFilters(params, 'current-profile')
  const html = renderToStaticMarkup(<ActionFilterBar filters={filters} count={1} view="My Work" questions={[]} />)
  const forms = html.match(/<form\b[\s\S]*?<\/form>/g) || []
  expect(forms).toHaveLength(3)
  return { html, forms }
}

describe('Actions filter forms', () => {
  it('keeps My Work in mobile search, drawer and desktop Apply without serialising the user ID', () => {
    const { forms, html } = renderBar({
      view: 'my_work',
      assigned_to: 'someone-else',
      q: 'aisle',
      priority: 'high',
    })
    for (const form of forms) {
      expect(form).toContain('name="view" value="my_work"')
      expect(form).toContain('name="q"')
      expect(form).toContain('value="aisle"')
    }
    expect(forms[0]).toContain('name="priority" value="high"')
    for (const form of forms.slice(1)) expect(form).toContain('value="high" selected=""')
    expect(html).not.toMatch(/current-profile|someone-else|assigned_to/)
    expect(html).toContain('href="/actions?view=my_work"')
    expect(html).toContain('aria-label="Remove High priority filter"')
    expect(html).toContain('href="/actions?view=my_work&amp;q=aisle"')
  })

  it('round trips an explicit assignee on a filtered team list', () => {
    const { forms } = renderBar({ view: 'my_team', assigned_to: 'selected-profile', status: 'blocked' })
    for (const form of forms) {
      expect(form).toContain('name="assigned_to" value="selected-profile"')
      expect(form).toContain('name="view" value="my_team"')
    }
    expect(forms[0]).toContain('name="status" value="blocked"')
    for (const form of forms.slice(1)) expect(form).toContain('value="blocked" selected=""')
  })
})
