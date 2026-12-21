'use server'

import { requirePermission } from '@/lib/permissions'

export async function getAttachmentDownloadUrl(attachmentId: string) {
  const { supabase } = await requirePermission('viewEvidence')

  const { data: attachment, error } = await supabase
    .from('fa_attachments')
    .select('file_path')
    .eq('id', attachmentId)
    .single()

  if (error || !attachment) {
    throw new Error('Attachment not found')
  }

  const { data } = await supabase.storage
    .from('fa-attachments')
    .createSignedUrl(attachment.file_path, 3600) // 1 hour expiry

  if (!data) {
    throw new Error('Failed to generate download URL')
  }

  return data.signedUrl
}
