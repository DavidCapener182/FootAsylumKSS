import type { UnifiedAction } from './types'

export function isActiveAction(action: UnifiedAction) {
  return !action.archived && !['complete', 'completed', 'cancelled'].includes(action.status.toLowerCase())
}

export function isBlockedAction(action: UnifiedAction) {
  return isActiveAction(action) && (action.status === 'blocked' || !!action.blocked_reason)
}

// Due dates are calendar dates. Match the date-only boundaries of the Actions query.
export function actionDates(now = new Date()) {
  const end = new Date(now)
  end.setUTCDate(end.getUTCDate() + 7)
  return { today: now.toISOString().slice(0, 10), nextWeek: end.toISOString().slice(0, 10) }
}

export function isOverdueAction(action: UnifiedAction, today = actionDates().today) {
  return isActiveAction(action) && action.due_date < today
}

export function actionSummary(actions: UnifiedAction[], { today, nextWeek } = actionDates()) {
  const active = actions.filter(isActiveAction)
  return {
    totalActions: actions.length,
    activeActions: active.length,
    overdueCount: active.filter(action => action.due_date < today).length,
    dueTodayCount: active.filter(action => action.due_date === today).length,
    dueSoonCount: active.filter(action => action.due_date > today && action.due_date <= nextWeek).length,
  }
}
