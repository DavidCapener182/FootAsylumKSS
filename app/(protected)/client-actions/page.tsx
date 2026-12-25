import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { getClientAuditActions } from '@/lib/client-audit-actions'

export const dynamic = 'force-dynamic'

const views = [
  { id: 'current', label: 'Current', href: '/client-actions' },
  { id: 'history', label: 'History', href: '/client-actions?view=history' },
] as const

export default async function ClientActionsPage({ searchParams }: { searchParams?: { view?: string } }) {
  const { profile } = await requireRole(['area_manager'])
  const view = searchParams?.view === 'history' ? 'history' : 'current'
  const history = view === 'history'
  const actions = await getClientAuditActions(profile, view)
  return <div className="min-h-full bg-slate-50 px-4 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <h1 className="text-3xl font-bold text-slate-950">H&S Audit Actions</h1>
    <p className="mt-2 text-sm text-slate-600">
      {history
        ? 'Completed, cancelled and archived actions for your assigned stores. Archiving an action preserves its original status.'
        : 'Current actions for your assigned stores. Contact KSS to update an action.'}
    </p>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Audit action views" className="flex gap-2">
        {views.map(item => (
          <Link key={item.id} href={item.href} prefetch={false} aria-current={view === item.id ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold ${view === item.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-800 hover:bg-slate-100'}`}>
            {item.label}
          </Link>
        ))}
      </nav>
      <Link href="/fra-action-plans" className="inline-flex min-h-11 items-center font-semibold text-indigo-700">Open FRA action plans</Link>
    </div>
    {!actions.length ? <p className="mt-6 rounded-xl bg-white p-6">
      {history ? 'No past audit actions for your stores.' : 'No current audit actions for your stores.'}
    </p> :
      <div className="mt-6 grid gap-4 md:grid-cols-2">{actions.map(action => <article key={action.id} className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-sm font-semibold text-indigo-700">{action.storeCode} · {action.storeName}</p>
        <h2 className="mt-2 font-bold text-slate-950">{action.title}</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{action.description}</p>
        <p className="mt-3 text-sm text-slate-600">
          {action.priority} priority · {history ? 'Recorded status ' : ''}{String(action.status).replaceAll('_', ' ')}
          {action.due_date && ` · ${history ? 'Original due date' : 'Due'} ${action.due_date}`}
        </p>
        {action.source_audit_number ? <p className="mt-1 text-xs text-slate-500">Audit {action.source_audit_number}{action.source_audit_date ? ` · ${action.source_audit_date}` : ''}</p> : null}
      </article>)}</div>}
  </div></div>
}
