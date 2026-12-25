import type { AuditBundle } from '@/lib/audit-studio/types'
import { currentRevisitEvidence } from './revisit-versions'

export type Revisit = {
  replaces_id?: string | null
  id: string
  original_history_id: string
  revisit_date: string
  notes: string
  file_name: string
  mime_type: string
  created_at: string
  file_sha256: string
}

export type ComparisonPhoto = {
  id: string
  historyId: string
  date: string
  name: string
  detail: string
  hash: string | null
} & ({ source: 'audit'; auditId: string } | { source: 'revisit' })

type PublishedVisit = Pick<
  NonNullable<AuditBundle['history']>[number],
  'id' | 'audit_year' | 'audit_number' | 'visit_date' | 'pdf_path'
>

// Only include attachments referenced by the published H&S document. Other files
// on the same audit can include removed evidence and signature attachments.
export function publishedPhotos(bundle: AuditBundle, storeId: string, visit: PublishedVisit): ComparisonPhoto[] {
  const { audit, publication } = bundle
  if (
    audit.store_id !== storeId ||
    audit.status !== 'completed' ||
    audit.document.purpose !== 'store' ||
    audit.document.site.visitDate !== visit.visit_date ||
    !publication ||
    !visit.pdf_path ||
    publication.pdf_path !== visit.pdf_path ||
    publication.audit_number !== visit.audit_number ||
    publication.audit_year !== visit.audit_year
  )
    return []

  const questions = new Map(
    bundle.template.sections.flatMap(section => section.checks.map(q => [q.id, q.question] as const))
  )
  const files = new Map(bundle.evidence.map(file => [file.id, file]))
  const photos: ComparisonPhoto[] = []
  for (const ref of audit.document.evidence) {
    const file = files.get(ref.id)
    const question = questions.get(ref.questionId)
    if (!question && !['site', 'site-information'].includes(ref.questionId)) continue
    if (
      file?.audit_id !== audit.id ||
      file.status !== 'ready' ||
      file.questionId !== ref.questionId ||
      !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.file_type)
    )
      continue
    photos.push({
      source: 'audit',
      auditId: audit.id,
      historyId: visit.id,
      id: file.id,
      name: file.file_name,
      date: visit.visit_date,
      hash: file.sha256,
      detail: [ref.caption, ref.location, question ? ref.questionId + ' · ' + question : 'Site details']
        .filter(Boolean)
        .join(' · '),
    })
  }
  return photos
}

export function revisitPhotos(rows: Revisit[], historyId: string): ComparisonPhoto[] {
  return currentRevisitEvidence(rows.filter(row => row.original_history_id === historyId))
    .filter(row => ['image/jpeg', 'image/png', 'image/webp'].includes(row.mime_type))
    .map(row => ({
      source: 'revisit' as const,
      historyId,
      id: row.id,
      date: row.revisit_date,
      name: row.file_name,
      detail: row.notes,
      hash: row.file_sha256,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// A different file version is not a later visit. Matching the issue itself is
// always a reviewer decision, never inferred from dates or names.
export function canCompare(earlier: ComparisonPhoto, later: ComparisonPhoto) {
  return (
    earlier.historyId === later.historyId &&
    later.source === 'revisit' &&
    earlier.date < later.date &&
    earlier.id !== later.id &&
    (!earlier.hash || earlier.hash !== later.hash)
  )
}
