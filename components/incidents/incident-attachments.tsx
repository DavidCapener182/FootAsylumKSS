'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { format } from 'date-fns'
import { Upload } from 'lucide-react'
import { prepareIncidentFile, uploadIncidentFile, type IncidentEvidence } from '@/lib/incidents/evidence'

interface IncidentAttachmentsProps {
  incidentId: string
  attachments: any[]
  canUpload: boolean
}

export function IncidentAttachments({ incidentId, attachments, canUpload }: IncidentAttachmentsProps) {
  const [isUploading, setIsUploading] = useState(false)
  const router = useRouter()

  const picker = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<IncidentEvidence[]>([])

  async function upload(files: IncidentEvidence[]) {
    setError('')
    setIsUploading(true)
    let remaining = files
    try {
      while (remaining.length) {
        await uploadIncidentFile(incidentId, remaining[0])
        remaining = remaining.slice(1)
      }
    } catch {
      setError('Some files could not be saved. Check your connection and retry.')
    } finally {
      setPending(remaining)
      setIsUploading(false)
      if (files.length > remaining.length) router.refresh()
    }
  }

  async function chooseFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length) return
    setIsUploading(true)
    setError('')
    try {
      await upload(await Promise.all(files.map(prepareIncidentFile)))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Choose the files again.')
      setIsUploading(false)
    }
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Attachments</CardTitle>
            {canUpload && (
              <div className="flex flex-wrap gap-2">
                <input ref={picker} type="file" hidden multiple disabled={isUploading} onChange={chooseFiles} />
                <Button type="button" disabled={isUploading} onClick={() => pending.length ? void upload(pending) : picker.current?.click()}>
                  <Upload className="mr-2 h-4 w-4" />
                  {isUploading ? 'Uploading…' : pending.length ? `Retry (${pending.length})` : 'Upload evidence'}
                </Button>
                {!!pending.length && !isUploading && (
                  <Button type="button" variant="outline" onClick={() => { setPending([]); setError('') }}>Cancel retry</Button>
                )}
              </div>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </CardHeader>
        <CardContent>
          {attachments.length === 0 ? (
            <p className="text-muted-foreground">No attachments uploaded yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>File Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Uploaded By</TableHead>
                    <TableHead>Uploaded At</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attachments.map((attachment) => (
                    <TableRow key={attachment.id}>
                      <TableCell className="font-medium">{attachment.file_name}</TableCell>
                      <TableCell>{attachment.file_type}</TableCell>
                      <TableCell>{(attachment.file_size / 1024).toFixed(2)} KB</TableCell>
                      <TableCell>{attachment.uploaded_by?.full_name || 'Unknown'}</TableCell>
                      <TableCell>{format(new Date(attachment.created_at), 'dd MMM yyyy HH:mm')}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="sm" asChild>
                          <a href={`/api/attachments/${attachment.id}/download`} target="_blank" rel="noopener noreferrer">
                            Download
                          </a>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
