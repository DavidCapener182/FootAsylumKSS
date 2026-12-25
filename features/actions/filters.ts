import type { ActionFilters } from './types'

export type ActionSearch = Partial<Record<keyof ActionFilters, string | string[]>>

const fields = [
  'view',
  'assigned_to',
  'q',
  'status',
  'priority',
  'store_question',
  'date_from',
  'date_to',
  'overdue',
] as const

/** The current user is resolved on the server, including when reopening a saved view. */
export function actionFilters(params: ActionSearch, userId: string): ActionFilters {
  const filters: ActionFilters = {}
  for (const key of fields) {
    const raw = params[key]
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim()
    if (!value) continue
    if (key === 'overdue') {
      if (value === 'true') filters.overdue = true
    } else if (value !== 'all' || !['status', 'priority', 'store_question'].includes(key)) {
      filters[key] = value
    }
  }
  if (filters.view === 'my_work') filters.assigned_to = userId
  return filters
}

/** Save a personal view as My Work, never as a hard-coded assignee. */
export function savedActionFilters(filters: ActionFilters) {
  const values = { ...filters }
  if (values.view === 'my_work') delete values.assigned_to
  return values
}

export function actionHref(filters: ActionFilters) {
  const search = new URLSearchParams()
  const values = savedActionFilters(filters)
  for (const key of fields) {
    const value = values[key]
    if (value) search.set(key, String(value))
  }
  return search.size ? '/actions?' + search.toString() : '/actions'
}

export function changeActionView(filters: ActionFilters, link: string) {
  const preset = Object.fromEntries(new URLSearchParams(link.split('?')[1]))
  return actionHref({ ...filters, view: undefined, assigned_to: undefined, ...preset })
}

export const clearActionFilters = (filters: ActionFilters) => actionHref({ view: filters.view })

export const statuses = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  complete: 'Complete',
  cancelled: 'Cancelled',
}
export const priorities = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }

function optionLabel(options: Record<string, string>, value?: string) {
  return value && Object.prototype.hasOwnProperty.call(options, value) ? options[value] : value
}

export function filterChips(filters: ActionFilters, assignee?: string | null) {
  const labels: Partial<Record<keyof ActionFilters, string>> = {
    q: 'Search “' + filters.q + '”',
    status: optionLabel(statuses, filters.status),
    priority: optionLabel(priorities, filters.priority) + ' priority',
    date_from: 'From ' + filters.date_from,
    date_to: 'To ' + filters.date_to,
    overdue: 'Overdue only',
    assigned_to: assignee ? 'Assigned to ' + assignee : 'Selected assignee',
    store_question: filters.store_question,
  }
  return fields.flatMap(key => {
    if (!labels[key] || !filters[key] || (key === 'assigned_to' && filters.view === 'my_work')) return []
    return [{ key, label: labels[key]!, href: actionHref({ ...filters, [key]: undefined }) }]
  })
}
