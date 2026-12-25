import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComparisonPhoto } from '@/lib/audit/revisit-photos'
import { readComparisonPhoto } from './read-comparison-photo'

const details = { id: 'photo', historyId: 'history', date: '2026-10-12', name: 'photo.jpg', detail: '', hash: null }
const original: ComparisonPhoto = { ...details, source: 'audit', auditId: 'audit' }
const revisit: ComparisonPhoto = { ...details, source: 'revisit' }
const signal = new AbortController().signal

function respond(mime: string, content: string, headers = {}) {
  vi.stubGlobal('window', { location: { origin: 'https://example.test' } })
  const fetch = vi.fn().mockResolvedValue(new Response(content, { headers: { 'Content-Type': mime, ...headers } }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Comparison images', () => {
  it('requests the Studio rendering through the protected endpoint', async () => {
    const fetch = respond('image/jpeg', 'example')
    expect((await readComparisonPhoto('store', original, signal)).type).toBe('image/jpeg')
    expect(fetch).toHaveBeenCalledWith('/api/audit-studio/audits/audit/evidence/photo', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    })
  })

  it('binds the revisit request to this store and refuses a failed verification', async () => {
    const fetch = respond('image/jpeg', 'different', { 'x-content-sha256': '0'.repeat(64) })
    await expect(readComparisonPhoto('store', revisit, signal)).rejects.toThrow('verification failed')
    expect(fetch).toHaveBeenCalledWith('/api/audit-revisits?storeId=store&evidenceId=photo', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    })
  })

  it.each([original, revisit])('rejects sign-in pages, PDFs and empty $source photos', async photo => {
    for (const [mime, contents] of [
      ['text/html', 'Sign in'],
      ['application/pdf', '%PDF-1.7'],
      ['image/jpeg', ''],
    ]) {
      respond(mime, contents)
      await expect(readComparisonPhoto('store', photo, signal)).rejects.toThrow()
    }
  })
})
