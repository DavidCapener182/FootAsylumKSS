import { compressEvidenceImage } from '@/lib/offline/images'

// ArrayBuffers also work in WebKit contexts that cannot persist a File in IndexedDB.
export type IncidentEvidence = {
  id: string
  name: string
  type: string
  data: ArrayBuffer
}

export const MAX_INCIDENT_FILE_BYTES = 4 * 1024 * 1024
export const FILE_SIZE_HINT = 'Choose a smaller file. Each file can be up to 4 MB after photo compression.'

export async function prepareIncidentFile(file: File): Promise<IncidentEvidence> {
  const prepared = await compressEvidenceImage(file).catch(() => file)
  if (!prepared.size) throw new Error('This file is empty. Choose another file.')
  if (prepared.size > MAX_INCIDENT_FILE_BYTES) throw new Error(FILE_SIZE_HINT)
  return {
    id: crypto.randomUUID(),
    name: prepared.name,
    type: prepared.type || 'application/octet-stream',
    data: await prepared.arrayBuffer(),
  }
}

export async function uploadIncidentFile(incidentId: string, file: IncidentEvidence) {
  const body = new FormData()
  body.set('incidentId', incidentId)
  body.set('fileId', file.id)
  body.set('file', new Blob([file.data], { type: file.type }), file.name)
  const response = await fetch('/api/attachments/incident', { method: 'POST', body })
  if (response.status === 413) throw new Error(FILE_SIZE_HINT)
  if (!response.ok || (await response.json()).id !== file.id) {
    throw new Error('Could not save the file. Check your connection and retry.')
  }
}
