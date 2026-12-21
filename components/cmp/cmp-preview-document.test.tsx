import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CmpPreviewModel } from '@/lib/cmp/preview'
import { CmpPreviewDocument } from './cmp-preview-document'

function renderTable(rows: string[][], mode: 'preview' | 'print') {
  const model: CmpPreviewModel = {
    title: 'Practice plan',
    subtitle: '',
    coverRows: [],
    sections: [{
      key: 'risk',
      title: 'Operational risk assessment',
      blocks: [{
        type: 'multi_table',
        headers: ['Activity', 'Hazard', 'Who may be harmed', 'Controls in this CMP', 'Residual position'],
        rows,
      }],
    }],
    annexes: [],
  }
  return renderToStaticMarkup(<CmpPreviewDocument model={model} mode={mode} />)
}

describe('Crowd plan risk table', () => {
  it.each(['preview', 'print'] as const)('paginates long cells and keeps every answer in %s order', (mode) => {
    const items = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name}-${i}`)
    const controls = items('control', 368)
    const hazards = items('hazard', 137)
    const rows = [
      ['Gate A', hazards.join(' '), 'Customers', controls.join(' '), 'Check before opening'],
      ['Gate B', 'Other hazard', 'Colleagues', 'Final control', 'Last entry'],
    ]
    const html = renderTable(rows, mode)
    const pages = html.split('<section').filter(page => page.includes('<table'))
    expect(pages.length).toBeGreaterThan(2)
    for (const page of pages) {
      expect(page).toContain('Controls in this CMP')
      expect(page).toContain('Residual position')
      expect((page.match(/control-\d+/g) || []).length).toBeLessThan(130)
    }
    expect(html.match(/control-\d+/g)).toEqual(controls)
    expect(html.match(/hazard-\d+/g)).toEqual(hazards)
    expect(html.match(/Check before opening/g)).toHaveLength(1)
    expect(pages.at(-1)).toContain('Last entry')
  })

  it('splits a reference that has no spaces without losing characters', () => {
    const code = 'Z'.repeat(3200)
    const html = renderTable([['Gate', 'Queue', 'Staff', code, 'Review']], 'print')
    expect(html.match(/Controls in this CMP/g)!.length).toBeGreaterThan(2)
    expect(html.match(/Z{10,}/g)?.join('')).toBe(code)
    expect(html.match(/Review/g)).toHaveLength(1)
  })

  it('keeps short rows together and omits empty continuation sheets', () => {
    const html = renderTable([['Gate A', 'Queue', 'Staff', 'Sample control', 'Review']], 'preview')
    expect(html.match(/Controls in this CMP/g)).toHaveLength(1)
    expect(html).not.toContain('Continued')
  })
})
