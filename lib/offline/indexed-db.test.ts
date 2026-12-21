import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { prepareIncidentFile, type IncidentEvidence } from '@/lib/incidents/evidence'
import { countOfflineDrafts, deleteOfflineDraft, getOfflineDraft, saveOfflineDraft } from './indexed-db'

const stamp = '2026-12-21T11:00:00Z'
const draft = {
  id: 'incident-new-first',
  kind: 'incident' as const,
  createdAt: stamp,
  updatedAt: stamp,
  payload: { summary: 'Training report' },
}

beforeEach(() => {
  vi.stubGlobal('window', { indexedDB: new IDBFactory() })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('device drafts', () => {
  it('keeps evidence, the original incident reference and a second account separate on retry', async () => {
    const file = await prepareIncidentFile(new File(['example'], 'capture.jpg', { type: 'image/jpeg' }))
    await saveOfflineDraft({ ...draft, recordId: 'case', payload: { evidence: [file] } })
    await saveOfflineDraft({ ...draft, id: 'incident-new-second' })
    expect(await countOfflineDrafts()).toBe(2)
    const stored = await getOfflineDraft<{ evidence: IncidentEvidence[] }>(draft.id)
    expect(stored?.recordId).toBe('case')
    expect(stored?.payload.evidence[0]).toMatchObject({ id: file.id, name: 'capture.jpg', type: 'image/jpeg' })
    expect(new TextDecoder().decode(stored?.payload.evidence[0].data)).toBe('example')
    await deleteOfflineDraft(draft.id)
    expect(await countOfflineDrafts()).toBe(1)
    expect(await getOfflineDraft('incident-new-second')).toEqual({ ...draft, id: 'incident-new-second' })
  })

  it('reports failure when a transaction aborts after the put succeeds', async () => {
    const original = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (this: IDBObjectStore, value) {
      const request = original.call(this, value)
      request.addEventListener('success', () => this.transaction.abort())
      return request
    })
    await expect(saveOfflineDraft(draft)).rejects.toThrow()
    expect(await countOfflineDrafts()).toBe(0)
  })
})
