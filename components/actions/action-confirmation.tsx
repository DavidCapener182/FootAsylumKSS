'use client'

import { useState, type ReactElement } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'

type Props = {
  actionTitle: string
  operation: 'complete' | 'delete'
  children: ReactElement
  run: () => Promise<unknown>
  onConfirmed?: () => void
}

export function ActionConfirmation({ actionTitle, operation, children, run, onConfirmed }: Props) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const router = useRouter()
  const deleting = operation === 'delete'
  const submitLabel = deleting ? 'Delete' : 'Complete'
  const busyLabel = deleting ? 'Deleting…' : 'Completing…'

  async function confirm() {
    if (pending) return
    if (failed) {
      setOpen(false)
      router.refresh()
      return
    }
    setPending(true)
    try {
      await run()
    } catch {
      setFailed(true)
      return
    } finally {
      setPending(false)
    }
    setOpen(false)
    toast({ variant: 'success', title: deleting ? 'Action deleted' : 'Action completed', description: actionTitle })
    onConfirmed?.()
    router.refresh()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (pending) return
        setOpen(next)
        setFailed(false)
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="bottom-0 top-auto h-auto max-h-[90dvh] rounded-t-2xl bg-white md:bottom-auto md:top-[22dvh] md:max-h-[74dvh]">
        <DialogTitle className="pr-10 text-xl">
          {deleting ? 'Delete action?' : 'Mark action as complete?'}
        </DialogTitle>
        <DialogDescription className="break-words text-base text-slate-700 [overflow-wrap:anywhere]">
          {actionTitle}
          {deleting && <strong className="mt-2 block text-sm text-red-800">This cannot be undone.</strong>}
        </DialogDescription>
        {failed && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
            We couldn’t confirm the change. Refresh the list to check its current status before trying again.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button
            type="button"
            className="min-h-12"
            variant="outline"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className={deleting && !failed ? 'min-h-12 bg-red-700 px-2 hover:bg-red-800' : 'min-h-12 px-2'}
            variant={deleting && !failed ? 'destructive' : 'default'}
            aria-busy={pending}
            disabled={pending}
            onClick={confirm}
          >
            {pending && <Loader2 size={16} aria-hidden className="motion-safe:animate-spin" />}
            {pending ? busyLabel : failed ? 'Refresh list' : submitLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
