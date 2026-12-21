import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { logActivity } from '@/lib/activity-log'
import { MAX_INCIDENT_FILE_BYTES } from '@/lib/incidents/evidence'
import { isPermissionError, requirePermission } from '@/lib/permissions'
import { optimizeStorageImage } from '@/lib/storage/optimize-image'

const uuid = z.string().uuid()
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status })

// Use multipart uploads for individual files. Passing File as a plain server
// action argument loses its contents on the version of React used here.
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin && origin !== `${request.nextUrl.protocol}//${request.headers.get('host')}`) {
    return error('Invalid origin', 403)
  }

  try {
    const { supabase, userId } = await requirePermission('uploadEvidence')
    if (Number(request.headers.get('content-length')) > MAX_INCIDENT_FILE_BYTES + 65536) {
      return error('File too large', 413)
    }
    const form = await request.formData().catch(() => null)
    const incidentId = uuid.safeParse(form?.get('incidentId'))
    const fileId = uuid.safeParse(form?.get('fileId'))
    const source = form?.get('file')
    if (!incidentId.success || !fileId.success || !(source instanceof File) || !source.size) {
      return error('Choose a file and an incident', 400)
    }
    if (source.size > MAX_INCIDENT_FILE_BYTES) return error('File too large', 413)
    const id = incidentId.data
    const { data: current, error: lookupError } = await supabase.from('fa_incidents').select('id').eq('id', id).maybeSingle()
    if (lookupError) return error('Could not check this incident', 503)
    if (!current) return error('Incident unavailable', 404)

    // A connection can drop after the insert but before the phone receives
    // confirmation. Only acknowledge an earlier upload for this user and case.
    const { data: existing, error: checkError } = await supabase.from('fa_attachments')
      .select('id').eq('id', fileId.data).eq('entity_type', 'incident').eq('entity_id', id)
      .eq('uploaded_by_user_id', userId).maybeSingle()
    if (checkError) return error('Could not check this file', 503)
    if (existing) return NextResponse.json({ id: existing.id })

    const file = await optimizeStorageImage(source)
    const extension = file.name.match(/\.([a-z0-9]{1,10})$/i)?.[1] || 'bin'
    const path = `incident/${id}/${randomUUID()}.${extension}`
    const bucket = supabase.storage.from('fa-attachments')
    const { error: uploadError } = await bucket.upload(path, file)
    if (uploadError) return error('Could not save file', 503)
    const { error: insertError } = await supabase.from('fa_attachments').insert({
      id: fileId.data,
      entity_type: 'incident',
      entity_id: id,
      file_name: file.name,
      file_path: path,
      file_type: file.type || 'application/octet-stream',
      file_size: file.size,
      uploaded_by_user_id: userId,
    })
    if (insertError) {
      await bucket.remove([path])
      return error('Could not attach file to incident', 503)
    }
    await logActivity('incident', id, 'ATTACHMENT_UPLOADED', { attachment_id: fileId.data, file_name: file.name })
    revalidatePath(`/incidents/${id}`)
    return NextResponse.json({ id: fileId.data })
  } catch (cause) {
    if (isPermissionError(cause)) return error('You cannot upload evidence here', cause.status)
    return error('Could not save this file. Try again.', 500)
  }
}
