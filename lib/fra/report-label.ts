export function reportStoreLabel(store: { store_name: string | null; store_code: string | null; address_line_1?: string | null }) {
  const name = store.store_name || store.store_code || 'Store'
  const building = store.address_line_1?.split(',')[0]?.trim()
  return building && /^WH\d+$/i.test(store.store_code || '') && !name.toLowerCase().includes(building.toLowerCase())
    ? `${name} · ${building}`
    : name
}

export function matchesReportStore(name: string, code: string, search: string) {
  const simplify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
  const term = simplify(search)
  const label = simplify(name)
  return !search.trim() || Boolean(term && (label.includes(term) || simplify(code).includes(term)
    || (/^p\d+$/.test(term) && label.includes(`point${term.slice(1)}`))))
}
