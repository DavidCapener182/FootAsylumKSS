'use client'

import { CheckCircle2 } from 'lucide-react'
import { updateAction } from '@/app/actions/actions'
import { completeStoreAction } from '@/app/actions/store-actions'
import { ActionConfirmation } from '@/components/actions/action-confirmation'
import { Button } from '@/components/ui/button'

interface CloseActionButtonProps {
  actionId: string
  actionTitle: string
  currentStatus: string
  sourceType?: 'incident' | 'store'
  onComplete?: () => void
}

export function CloseActionButton({
  actionId,
  actionTitle,
  currentStatus,
  sourceType = 'incident',
  onComplete,
}: CloseActionButtonProps) {
  if (['complete', 'completed', 'cancelled'].includes(currentStatus)) return null

  return (
    <ActionConfirmation
      actionTitle={actionTitle}
      operation="complete"
      run={() =>
        sourceType === 'store' ? completeStoreAction(actionId) : updateAction(actionId, { status: 'complete' })
      }
      onConfirmed={onComplete}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="px-2 text-slate-700 hover:bg-green-50 hover:text-green-800"
        title="Mark as complete"
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden /> Complete
      </Button>
    </ActionConfirmation>
  )
}
