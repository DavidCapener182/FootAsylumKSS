'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { documentHref, matchesNavigationPath, navigationPath } from './navigation-path'
import { Menu, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { UserRole } from '@/lib/auth'

import { cn } from '@/lib/utils'
import { isCmpSectionPath } from './cmp-chrome'
import { isEmpSectionPath } from './emp-chrome'
import { getMobileMoreItems, getMobileTabItems, isPrimaryMobilePath } from './mobile-nav-config'

export function MobileTabBar({ userRole }: { userRole?: UserRole | null }) {
  const pathname = usePathname() || '/'
  const searchParams = useSearchParams()
  const currentPath = navigationPath(pathname, searchParams?.get('kind'))
  const store = pathname === '/client-documents' ? searchParams?.get('store') : null
  const isCmpSection = isCmpSectionPath(pathname)
  const isEmpSection = isEmpSectionPath(pathname)
  const tabItems = getMobileTabItems(userRole)
  const moreItems = getMobileMoreItems(userRole)
  const moreActive = !isPrimaryMobilePath(currentPath, userRole)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreButton = useRef<HTMLButtonElement>(null)
  const moreOptions = useRef<HTMLDivElement>(null)
  const morePanelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let rafId = 0

    const updateBottomOffset = () => {
      window.cancelAnimationFrame(rafId)
      rafId = window.requestAnimationFrame(() => {
        const viewport = window.visualViewport
        const bottomOffset = viewport
          ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
          : 0

        document.documentElement.style.setProperty(
          '--mobile-tab-bottom-offset',
          `${Math.round(bottomOffset)}px`
        )
      })
    }

    updateBottomOffset()
    window.addEventListener('resize', updateBottomOffset)
    window.addEventListener('orientationchange', updateBottomOffset)
    window.visualViewport?.addEventListener('resize', updateBottomOffset)
    window.visualViewport?.addEventListener('scroll', updateBottomOffset)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', updateBottomOffset)
      window.removeEventListener('orientationchange', updateBottomOffset)
      window.visualViewport?.removeEventListener('resize', updateBottomOffset)
      window.visualViewport?.removeEventListener('scroll', updateBottomOffset)
      document.documentElement.style.removeProperty('--mobile-tab-bottom-offset')
    }
  }, [])

  useEffect(() => {
    setMoreOpen(false)
  }, [currentPath])

  useEffect(() => {
    if (!moreOpen) return

    const handleClickOutside = (event: PointerEvent) => {
      if (!morePanelRef.current) return
      if (!morePanelRef.current.contains(event.target as Node)) {
        setMoreOpen(false)
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMoreOpen(false)
        moreButton.current?.focus({ preventScroll: true })
      }
    }
    const options = moreOptions.current
    if (options) {
      options.scrollTop = 0
      options.querySelector('a')?.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', handleEscape)
    document.addEventListener('pointerdown', handleClickOutside)
    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.removeEventListener('pointerdown', handleClickOutside)
    }
  }, [moreOpen])

  if (isCmpSection || isEmpSection || currentPath === '/audit-studio' || currentPath.startsWith('/audit-studio/')) {
    return null
  }

  return (
    <nav
      className="no-print pointer-events-none fixed inset-x-0 z-40 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-3 md:hidden"
      aria-label="Primary navigation"
      style={{ bottom: 'var(--mobile-tab-bottom-offset, 0px)' }}
    >
      {moreOpen ? (
        <button
          type="button"
          className="pointer-events-auto fixed inset-0 cursor-default bg-transparent"
          aria-hidden="true"
          tabIndex={-1}
          onClick={() => setMoreOpen(false)}
        />
      ) : null}

      <div className="relative mx-auto max-w-[392px]" ref={morePanelRef}>
        <div
          className={cn(
            'absolute inset-x-0 bottom-full z-10 overflow-y-auto overscroll-contain mb-2 origin-bottom rounded-[28px] border border-slate-200/90 bg-[rgba(248,250,252,0.96)] p-3 shadow-[0_18px_38px_rgba(15,23,42,0.16)] backdrop-blur-2xl motion-safe:duration-150 ease-out',
            // Only transition visibility when closing. On open, the first link
            // needs to be visible immediately to receive keyboard focus.
            moreOpen
              ? 'pointer-events-auto visible translate-y-0 scale-100 opacity-100 motion-safe:transition-[transform,opacity]'
              : 'pointer-events-none invisible motion-safe:translate-y-2 motion-safe:scale-[0.985] opacity-0 motion-safe:transition-[transform,opacity,visibility]'
          )}
          id="mobile-more-options"
          ref={moreOptions}
          style={{ maxHeight: 'calc(100dvh - 7rem - env(safe-area-inset-bottom) - var(--mobile-tab-bottom-offset, 0px))' }}
          aria-hidden={!moreOpen}
        >
          <div className="grid grid-cols-3 gap-2">
            {moreItems.map((item) => {
              const Icon = item.icon
              const isActive = matchesNavigationPath(currentPath, item.href)

              return (
                <Link
                  key={item.href}
                  href={documentHref(item.href, store)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-h-[74px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2 text-center text-[10px] font-semibold motion-safe:transition-colors',
                    isActive
                      ? 'border-slate-300 bg-white text-slate-900 shadow-[0_8px_20px_rgba(15,23,42,0.09)]'
                      : 'border-slate-200 bg-slate-50/80 text-slate-600 active:bg-white'
                  )}
                  onClick={() => setMoreOpen(false)}
                  tabIndex={moreOpen ? undefined : -1}
                >
                  <Icon strokeWidth={1.9} className={cn('h-[18px] w-[18px]', isActive ? 'text-slate-900' : 'text-slate-600')} />
                  <span className="line-clamp-2 leading-tight">{item.label}</span>
                </Link>
              )
            })}
          </div>
        </div>

        <div className="pointer-events-auto grid grid-cols-[repeat(5,minmax(max-content,1fr))] gap-1 rounded-[22px] border border-slate-200/85 bg-[rgba(248,250,252,0.94)] p-1.5 shadow-[0_16px_34px_rgba(15,23,42,0.14)] backdrop-blur-2xl supports-[backdrop-filter]:bg-[rgba(248,250,252,0.88)]">
          {tabItems.map((item) => {
            const Icon = item.icon
            const isActive = matchesNavigationPath(currentPath, item.href)

            return (
              <Link
                key={item.href}
                href={documentHref(item.href, store)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-[15px] px-1 py-1.5 text-[10px] font-semibold tracking-[0.01em] motion-safe:transition-colors',
                  isActive
                    ? 'bg-[#0e1925] text-white shadow-[0_8px_20px_rgba(14,25,37,0.22)]'
                    : 'text-slate-600 active:bg-white'
                )}
              >
                <Icon
                  strokeWidth={1.9}
                  className={cn(
                    'h-[18px] w-[18px]',
                    isActive ? 'text-white' : 'text-slate-600'
                  )}
                />
                <span>{item.label}</span>
              </Link>
            )
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            className={cn(
              'flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-[15px] px-1 py-1.5 text-[10px] font-semibold tracking-[0.01em] motion-safe:transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white',
              moreActive
                ? 'bg-[#0e1925] text-white shadow-[0_8px_20px_rgba(14,25,37,0.22)]'
                : moreOpen
                ? 'bg-white text-slate-900 shadow-[inset_0_0_0_1px_rgba(148,163,184,0.16)]'
                : 'text-slate-600 active:bg-white'
            )}
            aria-label={moreOpen ? 'Close more navigation options' : 'Open more navigation options'}
            aria-controls="mobile-more-options"
            ref={moreButton}
            aria-expanded={moreOpen}
          >
            {moreOpen ? (
              <X strokeWidth={1.9} className={cn('h-[18px] w-[18px]', moreActive ? 'text-white' : moreOpen ? 'text-slate-900' : 'text-slate-600')} />
            ) : (
              <Menu strokeWidth={1.9} className={cn('h-[18px] w-[18px]', moreActive ? 'text-white' : moreOpen ? 'text-slate-900' : 'text-slate-600')} />
            )}
            <span>More</span>
          </button>
        </div>
      </div>
    </nav>
  )
}
