import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FraActionPlansClient, type FraReportStore } from './fra-action-plans-client'

const store: FraReportStore = {
  id: 'test', name: 'Example Branch', code: 'S0001', area: 'Test Area', manager: 'Test Manager',
  documents: [{ id: 'first', date: '2026-01-05' }, { id: 'second', date: '2025-01-05' }],
}

afterEach(() => { vi.unstubAllGlobals() })

describe('FRA report availability', () => {
  it('lists saved reports with no actions without inserting demo rows', () => {
    vi.stubGlobal('React', React)
    const html = renderToStaticMarkup(<FraActionPlansClient sourceActions={[]} reportStores={[store]} readOnlyRole="client_admin" liveMode />)
    expect(html).toContain(store.name)
    expect(html).toContain('2 PDFs · 0 actions')
    expect(html).not.toContain('Example Store One')
    expect(html).not.toContain('across 0 stores')
  })

  it('can open the store list from the tracker when other sites have actions', () => {
    vi.stubGlobal('React', React)
    const html = renderToStaticMarkup(<FraActionPlansClient reportStores={[store]} initialStoreView liveMode />)
    expect(html).toContain('Example Branch')
    expect(html).toContain('Example Store One')
  })
})
