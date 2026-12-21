type Incident = {
  status?: string | null
  _source_table?: string
  closed_at?: string | null
  closure_summary?: string | null
}

/** Closure evidence is separate from the time the incident occurred or was reported. */
export function incidentClosure(incident: Incident) {
  if (incident.status !== 'closed' && incident._source_table !== 'fa_closed_incidents') return null
  const date = incident.closed_at
  return {
    closedAt: date && Number.isFinite(Date.parse(date)) ? date : null,
    summary: incident.closure_summary?.trim() || null,
  }
}
