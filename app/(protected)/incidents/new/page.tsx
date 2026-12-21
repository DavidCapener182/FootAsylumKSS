import { GuidedIncidentForm } from '@/components/incidents/guided-incident-form'
import { requireRole } from '@/lib/auth'

export default async function NewIncidentPage() {
  const { profile } = await requireRole(['admin', 'ops'])
  return <GuidedIncidentForm key={profile.id} userId={profile.id} />
}
