'use client'

import { useToast } from '@/hooks/use-toast'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Toaster() {
  const { toasts, dismiss } = useToast()
  return (
    <div className="no-print pointer-events-none fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom)+var(--mobile-tab-bottom-offset,0px))] z-[100] mx-auto flex max-w-sm flex-col gap-2 md:inset-x-auto md:bottom-4 md:right-4 md:w-full">
      {toasts.map(toast => {
        const error = toast.variant === 'destructive'
        const success = toast.variant === 'success'
        const Icon = error ? AlertCircle : success ? CheckCircle2 : Info
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border py-2 pl-4 pr-2 shadow-lg motion-safe:animate-in motion-safe:slide-in-from-bottom-2 motion-safe:fade-in-0 motion-safe:duration-150',
              error
                ? 'border-red-200 bg-red-50 text-red-900'
                : success
                  ? 'border-[#1d3228] bg-[#1d3228] text-white'
                  : 'border-slate-200 bg-white text-slate-900'
            )}
          >
            <Icon aria-hidden size={19} className={cn('mt-3 shrink-0', success && 'text-[#d6fa88]')} />
            <div
              role={error ? 'alert' : 'status'}
              aria-atomic="true"
              className="min-w-0 flex-1 self-center py-2 text-sm [overflow-wrap:anywhere]"
            >
              {toast.title && <p className="font-semibold">{toast.title}</p>}
              {toast.description && <p className="mt-0.5 max-h-[22dvh] overflow-auto">{toast.description}</p>}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg focus-visible:outline focus-visible:outline-2"
            >
              <X size={17} aria-hidden />
            </button>
          </div>
        )
      })}
    </div>
  )
}
