type IncidentActivity = {
  action?: string
  entity_type?: string
  details?: { synthetic?: boolean }
  performed_by?: { full_name?: string | null } | null
  performed_by_user_id?: string | null
}

export function incidentActorName(activity: IncidentActivity, userMap: Map<string, string | null>, reporter?: string | null) {
  if (activity.action === 'CLOSED' && activity.details?.synthetic) return 'Name not recorded'
  if (activity.entity_type === 'incident' && activity.action === 'CREATED' && reporter && /\s-\smanager$/i.test(reporter.trim())) {
    return reporter.trim()
  }
  const profileName = activity.performed_by?.full_name
  if (typeof profileName === 'string' && profileName.trim()) return profileName.trim()
  const userId = activity.performed_by_user_id
  return userId ? userMap.get(userId) || 'Name not recorded' : 'System'
}
