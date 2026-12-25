'use client'

import { Trash2 } from 'lucide-react'
import { deleteAction } from '@/app/actions/actions'
import { ActionConfirmation } from '@/components/actions/action-confirmation'
import { Button } from '@/components/ui/button'

export function DeleteActionButton({ actionId, actionTitle }: { actionId: string; actionTitle: string }) {
  return (
    <ActionConfirmation actionTitle={actionTitle} operation="delete" run={() => deleteAction(actionId)}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Delete action ${actionTitle}`}
        className="rounded-full text-red-700 hover:bg-red-50 hover:text-red-800"
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </Button>
    </ActionConfirmation>
  )
}
