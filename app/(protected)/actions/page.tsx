import { WorkspaceMetrics } from '@/components/product/workspace-metrics'
import { requireRole } from '@/lib/auth'
import { can } from '@/lib/role-capabilities'
import { ActionFilterBar, ActionViews } from '@/components/actions/action-filters'
import {
  actionFilters,
  changeActionView,
  filterChips,
  savedActionFilters,
  type ActionSearch,
} from '@/features/actions/filters'
import { actionDates, actionSummary, isActiveAction, isBlockedAction } from '@/features/actions/summary'
import './actions.css'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ActionsTableRow } from '@/components/shared/actions-table-row'
import { ActionMobileCard } from '@/components/shared/action-mobile-card'
import { CheckSquare2, ChevronDown, FileText } from 'lucide-react'
import { formatStoreActionQuestionForDisplay } from '@/lib/store-action-titles'
import { buildStoreSummaryBullets as buildPersistedStoreSummaryBullets } from '@/lib/actions/action-summary'
import { getUnifiedActions } from '@/features/actions/query-service'
import type { UnifiedAction } from '@/features/actions/types'
import { getSavedViews } from '@/features/saved-views/query-service'
import { SavedViewBar } from '@/components/shared/saved-view-bar'

export default async function ActionsPage({ searchParams }: { searchParams: ActionSearch }) {
  const { profile } = await requireRole(['admin', 'ops', 'client', 'readonly'])
  const query = actionFilters(searchParams, profile.id)
  const filters = savedActionFilters(query)
  const canManageActions =
    can(profile.role, 'manageActions') && !['history', 'completed'].includes(filters.view || '')
  const [{ actions, storeQuestionOptions }, { actions: overviewActions }, savedViews] = await Promise.all([
    getUnifiedActions(query),
    getUnifiedActions({ view: 'all_records' }),
    getSavedViews('actions'),
  ])

  const dates = actionDates()
  const { today, nextWeek } = dates
  const { totalActions, activeActions, overdueCount, dueTodayCount, dueSoonCount } = actionSummary(actions, dates)
  const overview = actionSummary(overviewActions, dates)
  const activeOverview = overviewActions.filter(isActiveAction)
  const hasActiveFilters = filterChips(filters).length > 0
  const questions = Array.from(
    new Set([...storeQuestionOptions, ...(filters.store_question ? [filters.store_question] : [])])
  ).map(value => ({ value, label: formatStoreActionQuestionForDisplay(value) }))
  const assignee = filters.assigned_to
    ? overviewActions.find(action => action.assigned_to?.id === filters.assigned_to)?.assigned_to?.full_name
    : null

  const getLatestStoreScore = (action: UnifiedAction): number | null => {
    const scores = [
      action.store?.compliance_audit_2_overall_pct,
      action.store?.compliance_audit_1_overall_pct,
    ].filter((score): score is number => typeof score === 'number' && Number.isFinite(score))
    return scores.length > 0 ? scores[0] : null
  }

  const groupedActions = Array.from(
    actions.reduce((groups, action) => {
      const isStoreAction = action.source_type === 'store'
      const groupKey = isStoreAction
        ? `store:${action.store?.id || action.id}`
        : `incident:${action.incident_id || action.id}`
      const groupLabel = isStoreAction
        ? action.store?.store_code
          ? `${action.store.store_code} - ${action.store.store_name}`
          : action.store?.store_name || action.incident?.reference_no || 'Store Action'
        : action.incident?.reference_no || 'Incident Action'

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          key: groupKey,
          label: groupLabel,
          isStoreGroup: isStoreAction,
          actions: [] as UnifiedAction[],
        })
      }

      groups.get(groupKey)!.actions.push(action)
      return groups
    }, new Map<string, { key: string; label: string; isStoreGroup: boolean; actions: UnifiedAction[] }>())
  )
    .map(([, value]) => ({
      ...value,
      summaryBullets: value.isStoreGroup ? buildPersistedStoreSummaryBullets(value.actions) : [],
      activeCount: value.actions.filter(isActiveAction).length,
      highPriorityCount: value.actions.filter(action =>
        ['urgent', 'high'].includes(String(action.priority).toLowerCase())
      ).length,
      nextDueTime: Math.min(
        ...value.actions.map(action => new Date(action.due_date).getTime()).filter(time => Number.isFinite(time))
      ),
      lowestComplianceScore: Math.min(
        ...value.actions.map(getLatestStoreScore).filter((score): score is number => typeof score === 'number')
      ),
    }))
    .sort((a, b) => {
      if (filters.view === 'most_actions') {
        return (
          b.activeCount - a.activeCount ||
          a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
        )
      }
      if (filters.view === 'lowest_compliance') {
        const aScore = Number.isFinite(a.lowestComplianceScore) ? a.lowestComplianceScore : Number.MAX_SAFE_INTEGER
        const bScore = Number.isFinite(b.lowestComplianceScore) ? b.lowestComplianceScore : Number.MAX_SAFE_INTEGER
        return aScore - bScore || b.activeCount - a.activeCount
      }
      if (filters.view === 'high_priority') {
        return b.highPriorityCount - a.highPriorityCount || a.nextDueTime - b.nextDueTime
      }
      if (filters.view === 'due_soon') {
        return a.nextDueTime - b.nextDueTime || b.activeCount - a.activeCount
      }
      if (filters.view === 'recently_updated') {
        const latestA = Math.max(
          ...a.actions
            .map(action => new Date(action.updated_at || action.created_at || action.due_date).getTime())
            .filter(time => Number.isFinite(time))
        )
        const latestB = Math.max(
          ...b.actions
            .map(action => new Date(action.updated_at || action.created_at || action.due_date).getTime())
            .filter(time => Number.isFinite(time))
        )
        return (
          latestB - latestA || a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
        )
      }
      return a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
    })

  const quickViews = [
    {
      id: 'my_work',
      title: 'My Work',
      count: activeOverview.filter(action => action.assigned_to?.id === profile.id).length,
      href: '/actions?view=my_work',
      detail: 'Work assigned directly to you',
    },
    {
      id: 'my_team',
      title: 'My Team',
      count: overview.activeActions,
      href: '/actions?view=my_team',
      detail: 'All active team work',
    },
    {
      id: 'overdue',
      title: 'Overdue',
      count: overview.overdueCount,
      href: '/actions?view=overdue',
      detail: 'Past due and incomplete',
    },
    {
      id: 'due_week',
      title: 'Due This Week',
      count: overview.dueTodayCount + overview.dueSoonCount,
      href: '/actions?view=due_week',
      detail: 'Due in the next seven days',
    },
    {
      id: 'priority_one',
      title: 'Priority One',
      count: activeOverview.filter(action => ['urgent', 'high', 'p1'].includes(action.priority.toLowerCase()))
        .length,
      href: '/actions?view=priority_one',
      detail: 'Highest priority work',
    },
    {
      id: 'blocked',
      title: 'Blocked',
      count: overviewActions.filter(isBlockedAction).length,
      href: '/actions?view=blocked',
      detail: 'Work requiring intervention',
    },
    {
      id: 'awaiting_evidence',
      title: 'Awaiting Evidence',
      count: overviewActions.filter(
        action => !action.archived && action.verification_status === 'awaiting_evidence'
      ).length,
      href: '/actions?view=awaiting_evidence',
      detail: 'Completion proof outstanding',
    },
    {
      id: 'awaiting_verification',
      title: 'Awaiting Verification',
      count: overviewActions.filter(
        action => !action.archived && action.verification_status === 'awaiting_verification'
      ).length,
      href: '/actions?view=awaiting_verification',
      detail: 'Ready for manager verification',
    },
    {
      id: 'history',
      title: 'History',
      count: overviewActions.filter(action => action.archived).length,
      href: '/actions?view=history',
      detail: 'Completed and expired store actions',
    },
    /* These five views sort the current groups. */
    {
      id: 'high_priority',
      title: 'High Priority',
      count: actions.filter(
        action =>
          ['urgent', 'high'].includes(String(action.priority).toLowerCase()) &&
          !action.archived &&
          !['complete', 'cancelled'].includes(action.status)
      ).length,
      href: '/actions?view=high_priority',
      detail: 'High and urgent work first',
    },
    {
      id: 'due_soon',
      title: 'Due Soon',
      count: dueSoonCount + dueTodayCount,
      href: `/actions?view=due_soon&date_from=${today}&date_to=${nextWeek}`,
      detail: 'Due today through next 7 days',
    },
    {
      id: 'most_actions',
      title: 'Most Actions',
      count: groupedActions.filter(group => group.activeCount > 0).length,
      href: '/actions?view=most_actions',
      detail: 'Stores with the largest active workload',
    },
    {
      id: 'lowest_compliance',
      title: 'Lowest Compliance',
      count: groupedActions.filter(group => Number.isFinite(group.lowestComplianceScore)).length,
      href: '/actions?view=lowest_compliance',
      detail: 'Action groups sorted by latest audit score',
    },
    {
      id: 'recently_updated',
      title: 'Recently Updated',
      count: groupedActions.length,
      href: '/actions?view=recently_updated',
      detail: 'Newest action changes first',
    },
  ].map(view => ({ ...view, href: changeActionView(filters, view.href) }))
  const viewTitle =
    quickViews.find(view => view.id === filters.view)?.title ||
    (filters.view === 'completed' ? 'Completed' : 'All actions')

  return (
    <div className="flex min-h-screen flex-col gap-3 bg-slate-50 px-0 py-0 sm:gap-6 sm:px-6 sm:py-5 lg:px-8">
      {/* Header Section */}
      <div className="workspace-intro rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5 md:p-6">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-lime-700">
              <CheckSquare2 className="h-4 w-4" />
              Action Management
            </div>
            <h1 className="workspace-title mt-1 text-xl font-bold tracking-tight text-slate-950 sm:mt-2 sm:text-3xl">
              Actions
            </h1>
            <p className="mt-1 hidden max-w-2xl text-sm leading-6 text-slate-500 sm:block">
              Track audit, FRA and store follow-up actions, monitor due dates, and manage completion evidence.
            </p>
          </div>
        </div>
      </div>

      <details className="rounded-xl border border-slate-200 bg-white">
        <summary className="min-h-[44px] cursor-pointer px-4 py-3 text-sm font-semibold text-slate-600">
          Saved views
        </summary>
        <SavedViewBar feature="actions" initialViews={savedViews} currentFilters={filters} />
      </details>

      <WorkspaceMetrics
        label="Action overview"
        items={[
          { label: 'Total actions', value: totalActions },
          { label: 'Active', value: activeActions },
          { label: 'Overdue', value: overdueCount, attention: overdueCount > 0 },
          { label: 'Due today', value: dueTodayCount, attention: dueTodayCount > 0 },
          { label: 'Due soon', value: dueSoonCount },
        ]}
      />

      <ActionViews views={quickViews} active={filters.view} allHref={changeActionView(filters, '/actions')} />
      <Card className="overflow-hidden border-slate-200 bg-white shadow-sm">
        <CardHeader className="border-b px-3 py-3 sm:px-5 sm:py-4">
          <ActionFilterBar
            filters={filters}
            questions={questions}
            view={viewTitle}
            assignee={assignee}
            count={totalActions}
          />
        </CardHeader>
        <CardContent className="p-0">
          {actions.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-5 py-9 text-center text-slate-600">
              <FileText className="h-6 w-6" aria-hidden />
              <p className="font-semibold text-slate-900">
                {hasActiveFilters ? 'No matching actions' : 'No actions in this view'}
              </p>
              <p className="text-sm">
                {hasActiveFilters
                  ? 'Remove a filter or clear the filters to see more in ' + viewTitle + '.'
                  : 'Choose another view to see other work.'}
              </p>
            </div>
          )}
          {/* Mobile Card View */}
          <div className="space-y-2.5 p-3 empty:hidden xl:hidden">
            {groupedActions.map(group => (
              <details key={group.key} className="rounded-xl border border-slate-200 bg-white">
                <summary className="action-group cursor-pointer list-none px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="break-words font-mono text-xs font-semibold text-slate-700">
                      {group.label}
                    </span>
                    <span className="ml-2 flex shrink-0 items-center gap-2 text-xs text-slate-600">
                      {group.actions.length} {group.actions.length === 1 ? 'task' : 'tasks'}{' '}
                      <ChevronDown size={16} aria-hidden />
                    </span>
                  </div>
                </summary>
                <div className="space-y-2.5 border-t p-2.5">
                  {group.actions.map(action => (
                    <ActionMobileCard key={action.id} action={action} canManageActions={canManageActions} />
                  ))}
                  {group.isStoreGroup && group.summaryBullets.length > 0 ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Ops copy summary
                      </p>
                      <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-5 text-slate-700">
                        {group.summaryBullets.map((bullet: string) => `- ${bullet}`).join('\n')}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </details>
            ))}
          </div>

          {/* Desktop Table View */}
          <div className="hidden space-y-3 p-4 empty:!hidden xl:block">
            {groupedActions.map(group => (
              <details key={group.key} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <summary className="action-group cursor-pointer list-none border-b bg-slate-50 px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="break-words font-mono text-xs font-semibold text-slate-700">
                      {group.label}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-slate-600">
                      {group.actions.length} {group.actions.length === 1 ? 'task' : 'tasks'}{' '}
                      <ChevronDown size={16} aria-hidden />
                    </span>
                  </div>
                </summary>
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead className="font-semibold text-slate-500">Title</TableHead>
                      <TableHead className="font-semibold text-slate-500 w-[130px]">Reference</TableHead>
                      <TableHead className="font-semibold text-slate-500">Assigned To</TableHead>
                      <TableHead className="w-[100px] font-semibold text-slate-500">Priority</TableHead>
                      <TableHead className="font-semibold text-slate-500 w-[130px]">Due Date</TableHead>
                      <TableHead className="w-[120px] font-semibold text-slate-500">Status</TableHead>
                      <TableHead className="w-[160px] text-right font-semibold text-slate-500">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.actions.map(action => (
                      <ActionsTableRow key={action.id} action={action} canManageActions={canManageActions} />
                    ))}
                  </TableBody>
                </Table>
                {group.isStoreGroup && group.summaryBullets.length > 0 ? (
                  <div className="border-t bg-slate-50/60 px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Ops copy summary
                    </p>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-6 text-slate-700">
                      {group.summaryBullets.map((bullet: string) => `- ${bullet}`).join('\n')}
                    </pre>
                  </div>
                ) : null}
              </details>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
