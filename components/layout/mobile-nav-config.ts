import { Calendar as CalendarIcon, CheckSquare, ClipboardList, FilePenLine, Flame, LayoutDashboard, Route, Store } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { UserRole } from '@/lib/auth'
import { matchesNavigationPath } from './navigation-path'
import { canSeeNavItem, navItems } from './nav-items'

export type MobileTabItem = {
  href: string
  label: string
  icon: LucideIcon
}

const defaultMobileTabItems: MobileTabItem[] = [
  { href: '/dashboard', label: 'Today', icon: LayoutDashboard },
  { href: '/audit-tracker', label: 'Audits', icon: ClipboardList },
  { href: '/fire-risk-assessment', label: 'FRAs', icon: Flame },
  { href: '/stores', label: 'Stores', icon: Store },
]

const studioItem = navItems.find(item => item.href === '/audit-studio')

const fieldTabs: MobileTabItem[] = [
  { href: '/dashboard', label: 'Today', icon: LayoutDashboard },
  { href: '/route-planning', label: 'Routes', icon: Route },
  { href: '/audit-tracker', label: 'Audits', icon: ClipboardList },
]

const scopedClientMobileTabItems: MobileTabItem[] = [
  { href: '/client-stores', label: 'Stores', icon: Store },
  { href: '/client-documents?kind=hs', label: 'Audits', icon: ClipboardList },
  { href: '/client-documents?kind=fra', label: 'FRAs', icon: Flame },
  { href: '/fra-action-plans', label: 'FRA Plans', icon: CheckSquare },
]

const clientAdminMobileTabItems: MobileTabItem[] = [
  { href: '/client-overview', label: 'Today', icon: LayoutDashboard },
  { href: '/client-documents?kind=hs', label: 'Audits', icon: ClipboardList },
  { href: '/fra-action-plans', label: 'FRA Plans', icon: CheckSquare },
  { href: '/client-calendar', label: 'Calendar', icon: CalendarIcon },
]

const mobilePageTitles: Array<{ href: string; title: string }> = [
  { href: '/client-documents?kind=fra', title: 'Fire Risk Assessments' },
  { href: '/client-documents?kind=hs', title: 'H&S Audits' },
  { href: '/client-stores', title: 'Store Directory' },
  { href: '/client-overview', title: 'Today' },
  { href: '/client-actions', title: 'H&S Audit Actions' },
  { href: '/client-calendar', title: 'Calendar' },
  { href: '/dashboard', title: 'Today' },
  { href: '/incidents', title: 'Operational Records' },
  { href: '/actions', title: 'Actions' },
  { href: '/stores', title: 'Store Directory' },
  { href: '/audit-tracker', title: 'Compliance Audits' },
  { href: '/audit-studio', title: 'Audit Studio' },
  { href: '/audit-lab', title: 'SafeHub' },
  { href: '/fire-risk-assessment', title: 'Fire Risk Assessments' },
  { href: '/fra-action-plans', title: 'FRA Action Plans' },
  { href: '/route-planning', title: 'Route Planning' },
  { href: '/calendar', title: 'Calendar' },
  { href: '/reports', title: 'Reports & Exports' },
  { href: '/help', title: 'Help Centre' },
  { href: '/privacy', title: 'Privacy' },
  { href: '/admin/event-management-plans', title: 'Event Plans' },
  { href: '/admin/crowd-management-plans', title: 'Crowd Plans' },
  { href: '/admin/event-day', title: 'Event Day' },
  { href: '/admin', title: 'Admin' },
  { href: '/activity', title: 'Recent Activity' },
]

export function getMobileTabItems(userRole?: UserRole | null): MobileTabItem[] {
  if (userRole === 'area_manager') return scopedClientMobileTabItems
  if (userRole === 'client_admin') return clientAdminMobileTabItems
  if (userRole !== 'admin' && userRole !== 'ops') return defaultMobileTabItems

  return [
    ...fieldTabs,
    studioItem && canSeeNavItem(studioItem, userRole)
      ? { href: studioItem.href, label: studioItem.label, icon: FilePenLine }
      : { href: '/actions', label: 'Actions', icon: CheckSquare },
  ]
}

export function getMobileMoreItems(userRole?: UserRole | null): MobileTabItem[] {
  const primaryHrefs = new Set(getMobileTabItems(userRole).map((item) => item.href))

  return navItems
    .filter((item) => {
      if (item.action) return false
      if (primaryHrefs.has(item.href)) return false
      if (item.section === 'Administration') return false
      return canSeeNavItem(item, userRole)
    })
    .map((item) => ({
      href: item.href,
      label: item.label.length > 16 ? item.label.replace(' Assessment', '') : item.label,
      icon: item.icon as LucideIcon,
    }))
}

export function isPrimaryMobilePath(pathname: string, userRole?: UserRole | null): boolean {
  return getMobileTabItems(userRole).some((tab) => matchesNavigationPath(pathname, tab.href))
}

export function getMobilePageTitle(pathname: string): string {
  if (!pathname || pathname === '/') return 'Dashboard'

  const match = mobilePageTitles.find((item) => matchesNavigationPath(pathname, item.href))
  if (match) return match.title

  const segment = pathname
    .split('?')[0]
    .split('/')
    .filter(Boolean)
    .pop()

  if (!segment) return 'Dashboard'

  return segment
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}
