'use client'

import { useState, type FormEvent } from 'react'
import { CalendarPlus, Clock3 } from 'lucide-react'
import type { AuditScheduleData } from '@/features/audits/schedule-service'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

function relation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] || null : value
}

const emptyForm = { storeId: '', templateId: '', auditorId: '', scheduledAt: '', dueAt: '' }

export function AuditSchedulePanel({ initialData }: { initialData: AuditScheduleData }) {
  const [schedules, setSchedules] = useState(initialData.schedules)
  const [form, setForm] = useState(emptyForm)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const fields = [
    ['storeId', 'Store', initialData.stores],
    ['templateId', 'Template', initialData.templates],
    ['auditorId', 'Auditor', initialData.auditors],
  ] as const
  const missing = fields.find(([, , options]) => !options.length)
  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
    setMessage(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || missing) return
    // datetime-local has no offset. Resolve it on the auditor's device, including summer time.
    const start = new Date(form.scheduledAt)
    const due = new Date(form.dueAt)
    if (!(start < due)) {
      setMessage('Choose a due time after the start time.')
      return
    }
    setPending(true)
    setMessage(null)
    try {
      const response = await fetch('/api/audits/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, scheduledAt: start.toISOString(), dueAt: due.toISOString() }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok || !body?.schedule?.id) {
        setMessage(body?.error || 'Couldn’t confirm the booking. Check the active audits before trying again.')
        return
      }
      setSchedules((current) => [body.schedule, ...current])
      setForm(emptyForm)
      setMessage('Audit scheduled.')
    } catch {
      setMessage('Connection lost. Check the active audits before trying again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Card className="min-w-0 shadow-sm">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="flex items-center gap-2 text-lg">
          <CalendarPlus className="h-5 w-5 shrink-0" />Schedule an audit
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
        {missing ? (
          <p className="text-sm text-slate-700">No {missing[1].toLowerCase()} is available. Ask an administrator to add one before scheduling.</p>
        ) : (
          <form onSubmit={submit}>
            <fieldset disabled={pending} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {fields.map(([key, label, options]) => (
                <label key={key} className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-800">
                  <span>{label}</span>
                  <select
                    required
                    value={form[key]}
                    onChange={(event) => update(key, event.target.value)}
                    className="block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base font-normal"
                  >
                    <option value="">Choose {key === 'auditorId' ? 'an' : 'a'} {label.toLowerCase()}</option>
                    {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </select>
                </label>
              ))}
              {([['scheduledAt', 'Start date and time'], ['dueAt', 'Due date and time']] as const).map(([key, label]) => (
                <label key={key} className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-800">
                  <span>{label}</span>
                  <Input
                    type="datetime-local"
                    required
                    value={form[key]}
                    onChange={(event) => update(key, event.target.value)}
                    className="block min-h-11 w-full min-w-0 max-w-full text-base font-normal"
                  />
                </label>
              ))}
              <Button type="submit" className="min-h-11 self-end" disabled={pending}>
                {pending ? 'Scheduling…' : 'Schedule audit'}
              </Button>
            </fieldset>
            <p role="status" className="mt-3 text-sm text-slate-700 empty:hidden">{message}</p>
          </form>
        )}
        {schedules.length > 0 && (
          <div className="grid gap-2 lg:grid-cols-2">
            {schedules.slice(0, 8).map((schedule) => {
              const store = relation(schedule.store)
              const template = relation(schedule.template)
              const auditor = relation(schedule.auditor)
              return (
                <div key={schedule.id} className="min-w-0 rounded-xl border border-slate-200 p-3 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-semibold text-slate-900">{store?.store_name || 'Store'} · {template?.title || 'Audit'}</p>
                    <span className="rounded-full bg-violet-50 px-2 py-1 text-xs font-bold text-violet-700">{schedule.status}</span>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600">
                    <Clock3 className="h-4 w-4 shrink-0" />
                    <span>
                      {schedule.scheduled_at ? (
                        <time dateTime={schedule.scheduled_at} suppressHydrationWarning>
                          {new Date(schedule.scheduled_at).toLocaleString('en-GB', {dateStyle: 'medium', timeStyle: 'short'})}
                        </time>
                      ) : 'Not scheduled'} · {auditor?.full_name || 'Unassigned'}
                    </span>
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
