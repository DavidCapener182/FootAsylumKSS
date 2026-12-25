import { describe, expect, it } from 'vitest'
import {
  actionFilters,
  actionHref,
  changeActionView,
  clearActionFilters,
  filterChips,
  savedActionFilters,
} from './filters'
import { actionDates, actionSummary } from './summary'
import { presentUnifiedActions } from './query-service'

const params = (href: string) => Object.fromEntries(new URL(href, 'https://app.test').searchParams)
const incident = (id: string) => ({
  id,
  title: 'Check evidence',
  priority: 'high',
  due_date: '2027-03-01',
  status: 'open',
  assigned_to: { id, full_name: 'Sample' },
  incident_id: id,
  incident: { reference_no: id },
  description: null,
  created_at: null,
  updated_at: null,
  evidence_required: false,
  completion_notes: null,
})

describe('Actions views and refinements', () => {
  it('reopens a saved personal view for the signed-in user and keeps explicit team assignments', () => {
    const personal = actionFilters({ view: 'my_work', priority: 'high', overdue: 'true' }, 'me')
    const saved = savedActionFilters(personal)
    expect(saved).toEqual({ view: 'my_work', priority: 'high', overdue: true })
    expect(personal.assigned_to).toBe('me')
    expect(presentUnifiedActions([incident('other')], [], { view: 'my_work' }).actions).toEqual([])
    expect(actionFilters(params(actionHref(saved)), 'new-user')).toMatchObject({
      assigned_to: 'new-user',
      overdue: true,
    })
    expect(savedActionFilters({ view: 'my_team', assigned_to: 'selected' }).assigned_to).toBe('selected')
  })

  it('applies overdue and blocked consistently to active actions', () => {
    const rows = [
      { ...incident('me'), due_date: '2000-01-01', status: 'blocked' },
      { ...incident('other'), due_date: '2099-01-01', blocked_reason: 'Waiting' },
      { ...incident('closed'), due_date: '2000-01-01', blocked_reason: 'Waiting', status: 'complete' },
    ]
    expect(presentUnifiedActions(rows, [], { view: 'blocked' }).actions.map(a => a.id)).toEqual(['me', 'other'])
    for (const filters of [{ view: 'overdue' }, { overdue: true }, { view: 'my_team', overdue: true }])
      expect(presentUnifiedActions(rows, [], filters).actions.map(a => a.id)).toEqual(['me'])
  })

  it('keeps work due today out of the overdue total and excludes finished work', () => {
    const dates = actionDates(new Date('2027-03-01T20:00:00.000Z'))
    const rows = [
      incident('today'),
      { ...incident('before'), due_date: '2027-02-28' },
      { ...incident('later'), due_date: '2027-03-08' },
      { ...incident('closed'), status: 'complete' },
    ]
    expect(actionSummary(presentUnifiedActions(rows, [], {}).actions, dates)).toEqual({
      totalActions: 4,
      activeActions: 3,
      overdueCount: 1,
      dueTodayCount: 1,
      dueSoonCount: 1,
    })
  })

  it('keeps My Work for High, without passing a profile ID to My Team', () => {
    const filters = actionFilters({ view: 'my_work', assigned_to: 'other' }, 'me')
    const high = params(actionHref({ ...filters, priority: 'high' }))
    expect(high).toEqual({ view: 'my_work', priority: 'high' })
    const rows = [incident('me'), incident('other')]
    expect(presentUnifiedActions(rows, [], actionFilters(high, 'me')).actions.map(a => a.id)).toEqual(['me'])
    const team = params(changeActionView(actionFilters(high, 'me'), '/actions?view=my_team'))
    expect(team).toEqual({ view: 'my_team', priority: 'high' })
    expect(presentUnifiedActions(rows, [], actionFilters(team, 'me')).actions).toHaveLength(2)
  })

  it('preserves view, explicit assignment and all other values when a single chip is removed', () => {
    const q = 'Plant & machinery + #10'
    const filters = actionFilters(
      {
        view: 'history',
        assigned_to: 'abc',
        priority: 'low',
        status: 'in_progress',
        overdue: 'true',
        date_from: '2026-01-01',
        date_to: '2026-02-01',
        q,
        store_question: 'Fire doors?',
      },
      'me'
    )
    const chips = filterChips(filters, 'Sample')
    expect(chips).toHaveLength(8)
    for (const chip of chips) {
      const expected = params(actionHref(filters))
      delete expected[chip.key]
      expect(params(chip.href)).toEqual(expected)
    }
    expect(clearActionFilters(filters)).toBe('/actions?view=history')
    expect(actionHref({})).toBe('/actions')
    expect(
      actionFilters({ q: '  ', status: 'all', priority: 'all', store_question: 'all', overdue: 'false' }, 'me')
    ).toEqual({})
  })

  it('retains an explicit assignee on Apply and does not leak it into a different view', () => {
    expect(params(actionHref({ view: 'blocked', assigned_to: 'me', overdue: true }))).toEqual({
      view: 'blocked',
      assigned_to: 'me',
      overdue: 'true',
    })
    expect(
      params(
        changeActionView(
          { assigned_to: 'me', date_from: '2026-01-01' },
          '/actions?view=due_soon&date_from=2026-01-02&date_to=2026-01-09'
        )
      )
    ).toEqual({ view: 'due_soon', date_from: '2026-01-02', date_to: '2026-01-09' })
  })
})
