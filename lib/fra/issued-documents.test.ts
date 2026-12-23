import { describe, expect, it } from 'vitest'
import { hasActionSource, mergeIssuedFras } from './issued-documents'
import { matchesReportStore, reportStoreLabel } from './report-label'

const store = { id: 'aaa', fire_risk_assessment_date: '2026-02-11', fire_risk_assessment_pdf_path: null }
const path = 'fra/bbb/published/ccc.pdf'
const issued = {
  store_id: store.id, id: 'ccc', instance_id: 'bbb', pdf_path: path, pdf_sha256: 'e'.repeat(64),
  confirmed_at: '2026-03-06T12:00:00Z',
  fa_audit_instances: { store_id: store.id, status: 'completed', conducted_at: '2026-02-11T12:00:00Z' },
}
const saved = { id: 'history', store_id: store.id, visit_date: '2026-01-08', pdf_path: 'store/aaa/fra-123.pdf' }

describe('issued FRA catalogue', () => {
  it('lists a confirmed assessment without an action or a history entry and retains a distinct earlier report', () => {
    expect(mergeIssuedFras([store], [saved], [issued])).toEqual([
      { storeId: store.id, id: issued.id, date: '2026-02-11', path, sha256: issued.pdf_sha256 },
      { storeId: store.id, id: saved.id, date: '2026-01-08', path: saved.pdf_path },
    ])
  })

  it('keeps existing history links stable and shows the confirmed assessment date once', () => {
    const reports = mergeIssuedFras([store], [{ ...saved, pdf_path: path }], [issued])
    expect(reports).toMatchObject([{ id: saved.id, date: '2026-02-11', path }])
  })

  it('does not use a pending report, incomplete assessment or unrelated store even if a link remains', () => {
    const referenced = [{ ...saved, pdf_path: path }]
    for (const replacement of [
      { confirmed_at: null }, { store_id: 'bbb' }, { instance_id: 'ddd' },
      { fa_audit_instances: { ...issued.fa_audit_instances, status: 'in_progress' } },
      { fa_audit_instances: { ...issued.fa_audit_instances, store_id: 'bbb' } },
    ]) {
      expect(mergeIssuedFras([{ ...store, fire_risk_assessment_pdf_path: path }], referenced, [{ ...issued, ...replacement }])).toEqual([])
    }
  })

  it('recognises a dated store upload and binds its link to the original file', () => {
    const manual = { ...store, fire_risk_assessment_pdf_path: saved.pdf_path }
    const reports = mergeIssuedFras([manual], [], [])
    expect(reports[0]).toMatchObject({ path: saved.pdf_path, date: store.fire_risk_assessment_date })
    expect(mergeIssuedFras([{ ...manual, fire_risk_assessment_pdf_path: 'store/aaa/fra-999.pdf' }], [], [])[0].id).not.toBe(reports[0].id)
    expect(mergeIssuedFras([{ ...manual, fire_risk_assessment_date: null }], [], [])).toEqual([])
    expect(mergeIssuedFras([manual], [saved], [])).toHaveLength(1)
  })

  it('rejects wrong-store paths, non-FRA files and detached historical action sources', () => {
    const invalid = ['store/bbb/fra-123.pdf', 'store/aaa/audit-1.pdf', 'fra/bbb/hs-audit-1.pdf', 'https://example.org/report.pdf']
    expect(mergeIssuedFras([store], invalid.map(pdf_path => ({ ...saved, pdf_path })), [])).toEqual([])
    const action = { ...saved, source_origin: 'historical_pdf' }
    const reports = mergeIssuedFras([store], [saved], [])
    expect(hasActionSource(action, reports)).toBe(true)
    expect(hasActionSource({ ...action, store_id: 'another' }, reports)).toBe(false)
    expect(hasActionSource(action, mergeIssuedFras([store], [], [issued]))).toBe(false)
  })

  it('matches short store codes, spaces and warehouse building names', () => {
    expect(matchesReportStore('Example Park', 'S0012', '012')).toBe(true)
    expect(matchesReportStore('Example Park', 'S0012', 'examplepark')).toBe(true)
    const label = reportStoreLabel({ store_name: 'Sample', store_code: 'WH999', address_line_1: 'Point 12, Test Road' })
    expect(label).toBe('Sample · Point 12')
    expect(matchesReportStore(label, 'WH999', 'P12')).toBe(true)
    expect(matchesReportStore(label, 'WH999', 'Point')).toBe(true)
    expect(matchesReportStore(label, 'WH999', 'Point 12')).toBe(true)
    expect(matchesReportStore(label, 'WH999', '124')).toBe(false)
  })
})
