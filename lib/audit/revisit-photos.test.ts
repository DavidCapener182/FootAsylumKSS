import { describe, expect, it } from 'vitest'
import type { AuditBundle } from '@/lib/audit-studio/types'
import { canCompare, publishedPhotos, revisitPhotos, type Revisit } from './revisit-photos'

const visit = {
  id: 'history',
  audit_year: 2026,
  audit_number: 1,
  visit_date: '2026-09-01',
  pdf_path: 'private.pdf',
}
const ref = { id: 'photo', questionId: '07.01', caption: 'Stockroom', location: 'Shelf' }
const file = {
  ...ref,
  audit_id: 'audit',
  file_name: 'support.jpg',
  file_type: 'image/jpeg',
  status: 'ready',
  source_path: 'private-source',
  render_path: 'private-render',
  sha256: 'one',
}
function bundle() {
  return {
    audit: {
      id: 'audit',
      store_id: 'store',
      status: 'completed',
      document: {
        purpose: 'store',
        site: { visitDate: visit.visit_date },
        evidence: [ref],
      },
    },
    publication: { audit_year: 2026, audit_number: 1, pdf_path: 'private.pdf' },
    template: { sections: [{ checks: [{ id: ref.questionId, question: 'Storage?' }] }] },
    evidence: [file, { ...file, id: 'removed' }],
  } as unknown as AuditBundle
}
const row = (id: string, date: string, patch?: Partial<Revisit>): Revisit => ({
  id,
  original_history_id: visit.id,
  revisit_date: date,
  file_name: id + '.png',
  mime_type: 'image/png',
  file_sha256: id,
  notes: 'Stockroom shelf',
  created_at: date,
  ...patch,
})

describe('Revisit photo selection', () => {
  it('includes only attached published photos and keeps storage paths out of the response', () => {
    const photos = publishedPhotos(bundle(), 'store', visit)
    expect(photos).toHaveLength(1)
    expect(photos[0]).toMatchObject({ id: ref.id, date: visit.visit_date, auditId: 'audit', source: 'audit' })
    expect(JSON.stringify(photos)).not.toContain('private')
  })

  it('does not infer a match from date, store or score alone', () => {
    for (const patch of [
      { pdf_path: 'other' },
      { audit_year: 2027 },
      { audit_number: 2 },
      { visit_date: '2026-09-02' },
    ]) {
      expect(publishedPhotos(bundle(), 'store', { ...visit, ...patch })).toEqual([])
    }
    expect(publishedPhotos(bundle(), 'other', visit)).toEqual([])
    const draft = bundle()
    draft.audit.status = 'draft'
    expect(publishedPhotos(draft, 'store', visit)).toEqual([])
  })

  it('excludes pending files, documents, unrelated references and sign-off photos', () => {
    for (const patch of [
      { status: 'pending' },
      { file_type: 'application/pdf' },
      { questionId: '07.02' },
      { audit_id: 'other' },
    ]) {
      const changed = bundle()
      changed.evidence[0] = { ...changed.evidence[0], ...patch } as (typeof changed.evidence)[number]
      expect(publishedPhotos(changed, 'store', visit)).toEqual([])
    }
    const changed = bundle()
    changed.evidence[0] = { ...changed.evidence[0], questionId: 'sign-off' }
    changed.audit.document.evidence = [{ ...ref, questionId: 'sign-off' }]
    expect(publishedPhotos(changed, 'store', visit)).toEqual([])
  })

  it('only pairs distinct dates and files from the same original, excluding replaced versions and non-images', () => {
    const rows = [
      row('later', '2026-11-01'),
      row('first', '2026-10-01'),
      row('corrected', '2026-10-01', { replaces_id: 'first' }),
      row('document', '2026-10-10', { mime_type: 'application/pdf' }),
      row('other-store', '2026-10-16', { original_history_id: 'different' }),
    ]
    const photos = revisitPhotos(rows, visit.id)
    expect(photos.map(p => p.id)).toEqual(['corrected', 'later'])
    const [a, b] = photos
    const [original] = publishedPhotos(bundle(), 'store', visit)
    expect(canCompare(original, a)).toBe(true)
    expect(canCompare(a, b)).toBe(true)
    expect(canCompare(b, a)).toBe(false)
    expect(canCompare(a, { ...b, date: a.date })).toBe(false)
    expect(canCompare(a, { ...b, hash: a.hash })).toBe(false)
    expect(canCompare(a, { ...b, historyId: 'different' })).toBe(false)
  })
})
