import { describe, expect, it } from 'vitest'
import { matchesIssuedResult, signOffStage } from './sign-off-progress'

const preview = { revision: 7, hash: 'reviewed-file' }
const ready = {
  revision: 7,
  preview,
  seen: preview,
  approved: true,
  signature: 'test-stroke',
  hasIssues: false,
  dirty: false,
  outdated: false,
}
const review = {
  at: '2026-09-01',
  by: 'user',
  name: 'Sample',
  pdfRevision: 7,
  sha256: preview.hash,
  signature: 'test-stroke',
}
const issued = { ...review, issued: { storePath: 'test', sha256: 'signed', rating: 'sample' } }

describe('FRA sign-off guidance', () => {
  it('requires a rendered preview for this exact saved version, including when the file hash repeats', () => {
    for (const change of [
      { seen: undefined },
      { preview: undefined },
      { dirty: true },
      { revision: 8 },
      { seen: { ...preview, revision: 6 } },
      { seen: { ...preview, hash: 'other' } },
    ]) {
      expect(signOffStage({ ...ready, ...change })).toBe('preview')
    }
    expect(signOffStage({ ...ready, outdated: true })).toBe('outdated')
    expect(signOffStage({ ...ready, hasIssues: true })).toBe('checks')
  })
  it('keeps acknowledgement and a separate signature mandatory', () => {
    expect(signOffStage({ ...ready, approved: false })).toBe('confirm')
    expect(signOffStage({ ...ready, signature: '' })).toBe('sign')
    expect(signOffStage(ready)).toBe('ready')
  })
  it('only shows store publication for the matching issued result', () => {
    expect(signOffStage({ ...ready, signedOff: review })).toBe('reviewed')
    expect(signOffStage({ ...ready, signedOff: issued })).toBe('issued')
    const result = { signedOff: issued, revision: 8 }
    expect(matchesIssuedResult(result, preview)).toBe(true)
    expect(matchesIssuedResult({ ...result, signedOff: review }, preview)).toBe(false)
    expect(matchesIssuedResult({ ...result, revision: 9 }, preview)).toBe(false)
    expect(matchesIssuedResult(result, { ...preview, hash: 'different' })).toBe(false)
  })
})
