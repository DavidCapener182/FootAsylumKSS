// The two document tabs share a page. The page defaults to H&S when kind is absent.
export function navigationPath(pathname: string, kind?: string | null) {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  if (path !== '/client-documents') return path
  const documentKind = kind ?? new URLSearchParams(pathname.split('#')[0].split('?')[1]).get('kind')
  return `${path}?kind=${documentKind === 'fra' ? 'fra' : 'hs'}`
}

export function matchesNavigationPath(pathname: string, href: string) {
  const path = navigationPath(pathname)
  const target = navigationPath(href)
  if (target === '/audit-lab/templates') return path === '/audit-lab' || path.startsWith('/audit-lab/')
  if (target === '/admin' && /^\/admin\/(event-day|event-management-plans|crowd-management-plans)(\/|$)/.test(path)) {
    return false
  }
  return path === target || path.startsWith(`${target}/`)
}

export function documentHref(href: string, store?: string | null) {
  return store && href.startsWith('/client-documents?kind=')
    ? `${href}&store=${encodeURIComponent(store)}`
    : href
}
