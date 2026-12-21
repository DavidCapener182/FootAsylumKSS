import { describe, expect, it } from 'vitest'
import { incidentClosure } from './closure'

const reported = { occurred_at: '2026-10-03T11:00:00Z', reported_at: '2026-10-04T12:00:00Z' }

describe('incident closure display', () => {
  it.each(['open', 'under_investigation', 'actions_in_progress'])('does not show a closure for %s', status => {
    expect(incidentClosure({ ...reported, status })).toBeNull()
    expect(incidentClosure({ ...reported, status, closed_at: '2026-10-05T16:00:00Z' })).toBeNull()
  })

  it('never substitutes a report date for a missing closure date', () => {
    expect(incidentClosure({ ...reported, status: 'closed' })).toEqual({ closedAt: null, summary: null })
    expect(incidentClosure({ ...reported, _source_table: 'fa_closed_incidents', closed_at: 'invalid' })?.closedAt).toBeNull()
  })

  it('shows the recorded date and summary of an archived case', () => {
    const closed_at = '2026-10-05T16:00:00Z'
    expect(incidentClosure({ ...reported, _source_table: 'fa_closed_incidents', closed_at, closure_summary: '  Checked  ' }))
      .toEqual({ closedAt: closed_at, summary: 'Checked' })
  })
})
