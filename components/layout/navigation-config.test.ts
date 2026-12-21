import { describe, expect, it, vi } from 'vitest'
import { canSeeNavItem, navItems } from '@/components/layout/nav-items'
import { documentHref, matchesNavigationPath } from './navigation-path'
import { getMobilePageTitle, isPrimaryMobilePath, getMobileMoreItems, getMobileTabItems } from '@/components/layout/mobile-nav-config'

describe('role-aware product navigation', () => {
  it('groups desktop destinations by operational work', () => {
    expect(new Set(navItems.map((item) => item.section))).toEqual(new Set([
      'Today',
      'Assurance',
      'Stores',
      'Insights',
      'Events',
      'Administration',
    ]))
    expect(navItems.find((item) => item.href === '/help')?.label).toBe('Help Centre')
    expect(navItems.find((item) => item.href === '/privacy')?.section).toBe('Insights')
  })

  it('keeps the client mobile workspace focused on stores', () => {
    expect(getMobileTabItems('client').map((item) => item.label)).toEqual([
      'Today',
      'Audits',
      'FRAs',
      'Stores',
    ])
  })

  it.each([true, false])('shows Audit Studio to the field team only when enabled (%s)', async (enabled) => {
    vi.stubEnv('NEXT_PUBLIC_AUDIT_STUDIO_ENABLED', String(enabled))
    vi.resetModules()
    try {
      const mobile = await import('./mobile-nav-config')
      for (const role of ['admin', 'ops'] as const) {
        const tabs = mobile.getMobileTabItems(role)
        expect(tabs.map(item => item.href)).toEqual([
          '/dashboard', '/route-planning', '/audit-tracker', enabled ? '/audit-studio' : '/actions',
        ])
        expect(tabs[3].label).toBe(enabled ? 'Audit Studio' : 'Actions')
        const more = mobile.getMobileMoreItems(role)
        expect(more.filter(item => item.href === '/actions')).toHaveLength(enabled ? 1 : 0)
        expect(more.some(item => item.href === '/audit-studio')).toBe(false)
        expect(mobile.isPrimaryMobilePath('/audit-studio', role)).toBe(enabled)
        expect(mobile.isPrimaryMobilePath('/actions', role)).toBe(!enabled)
      }
      for (const role of ['client', 'area_manager', 'client_admin', 'readonly', 'pending', null] as const) {
        const all = [...mobile.getMobileTabItems(role), ...mobile.getMobileMoreItems(role)]
        expect(all.some(item => item.href === '/audit-studio')).toBe(false)
      }
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })

  it('does not expose event administration to non-admin mobile users', () => {
    const adminMore = getMobileMoreItems('admin').map((item) => item.href)
    const opsMore = getMobileMoreItems('ops').map((item) => item.href)

    expect(adminMore).toContain('/admin/event-day')
    expect(opsMore).not.toContain('/admin/event-day')
  })

  it('hides staff operational destinations from client navigation', () => {
    const clientMore = getMobileMoreItems('client').map((item) => item.href)

    expect(clientMore).not.toContain('/actions')
    expect(clientMore).not.toContain('/incidents')
    expect(clientMore).not.toContain('/reports')
    expect(navItems.find((item) => item.href === '/actions')?.clientHidden).toBe(true)
    expect(navItems.find((item) => item.href === '/incidents')?.clientHidden).toBe(true)
    expect(navItems.find((item) => item.href === '/reports')?.clientHidden).toBe(true)
    expect(clientMore).not.toContain('/fra-action-plans')
  })

  it('places FRA Action Plans under Assurance for KSS and limits Area Managers to their safe destinations', () => {
    const plans = navItems.find((item) => item.href === '/fra-action-plans')
    expect(plans?.section).toBe('Assurance')
    expect(canSeeNavItem(plans!, 'admin')).toBe(true)
    expect(canSeeNavItem(plans!, 'ops')).toBe(true)
    expect(canSeeNavItem(plans!, 'client')).toBe(false)
    expect(canSeeNavItem(plans!, 'client_admin')).toBe(true)

    expect(navItems.filter((item) => canSeeNavItem(item, 'area_manager')).map((item) => item.href)).toEqual([
      '/client-documents?kind=hs', '/client-documents?kind=fra', '/fra-action-plans', '/client-actions', '/client-stores', '/help', '/privacy',
    ])
    expect(getMobileTabItems('area_manager').map((item) => item.href)).toEqual(['/client-stores', '/client-documents?kind=hs', '/client-documents?kind=fra', '/fra-action-plans'])
    expect(getMobileMoreItems('area_manager').map((item) => item.href)).toEqual(['/client-actions', '/help', '/privacy'])
    expect(navItems.filter((item) => canSeeNavItem(item, 'client_admin')).map((item) => item.href)).toEqual([
      '/client-overview', '/client-documents?kind=hs', '/client-documents?kind=fra',
      '/fra-action-plans', '/client-stores', '/client-calendar', '/help', '/privacy',
    ])
    expect(getMobileMoreItems('client_admin').map(item => item.href)).toContain('/client-documents?kind=fra')
    expect(getMobileMoreItems('area_manager').map(item => item.href)).not.toContain('/client-calendar')
  })
})

describe('current navigation item', () => {
  it.each([
    ['/client-documents', 'Audits', 'H&S Audits'],
    ['/client-documents?kind=hs&store=example', 'Audits', 'H&S Audits'],
    ['/client-documents?store=example&kind=fra#section', 'FRAs', 'Fire Risk Assessments'],
    ['/client-documents/?kind=other', 'Audits', 'H&S Audits'],
  ])('marks one type for %s', (path, label, title) => {
    const selected = getMobileTabItems('area_manager').filter(item => matchesNavigationPath(path, item.href))
    expect(selected.map(item => item.label)).toEqual([label])
    expect(getMobilePageTitle(path)).toBe(title)
    expect(isPrimaryMobilePath(path, 'client_admin')).toBe(label === 'Audits')
  })

  it('keeps the selected store only on document links and handles nested destinations', () => {
    expect(documentHref('/client-documents?kind=fra', 'A&B')).toBe('/client-documents?kind=fra&store=A%26B')
    expect(documentHref('/client-stores', 'A&B')).toBe('/client-stores')
    expect(matchesNavigationPath('/stores/012', '/stores')).toBe(true)
    expect(matchesNavigationPath('/stores-extra', '/stores')).toBe(false)
    expect(matchesNavigationPath('/audit-lab/active', '/audit-lab/templates')).toBe(true)
    expect(matchesNavigationPath('/admin/event-day', '/admin')).toBe(false)
    expect(matchesNavigationPath('/admin/users', '/admin')).toBe(true)
  })
})
