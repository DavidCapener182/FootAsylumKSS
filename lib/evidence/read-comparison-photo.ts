import type { ComparisonPhoto } from '@/lib/audit/revisit-photos'
import { readRevisitEvidence } from './read-evidence'

export function auditPhotoHref(photo: ComparisonPhoto & { source: 'audit' }) {
  return `/api/audit-studio/audits/${encodeURIComponent(photo.auditId)}/evidence/${encodeURIComponent(photo.id)}`
}

/** Use the same authenticated report image as Audit Studio, including its HEIC conversion. */
export async function readComparisonPhoto(storeId: string, photo: ComparisonPhoto, signal: AbortSignal) {
  if (photo.source === 'revisit') {
    const query = new URLSearchParams({ storeId, evidenceId: photo.id })
    const { blob, mime } = await readRevisitEvidence('/api/audit-revisits?' + query, signal, photo.name)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime))
      throw new Error('This file is not a supported photo.')
    return blob
  }
  const response = await fetch(auditPhotoHref(photo), {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/jpeg')
    throw new Error('The audit photo could not be opened. Check your access and retry.')
  const blob = await response.blob()
  if (!blob.size) throw new Error('The photo is empty. Please retry.')
  return blob
}
