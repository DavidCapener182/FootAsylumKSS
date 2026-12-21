import { AuditLabWorkspace } from '../_components/workspace'
import { AuditSchedulePanel } from '@/components/audit/audit-schedule-panel'
import { getAuditScheduleData } from '@/features/audits/schedule-service'
import { requireRole } from '@/lib/auth'

export default async function ActiveAuditsPage() {
  await requireRole(['admin', 'ops'])
  const schedule = await getAuditScheduleData()
  return (
    <AuditLabWorkspace initialTab="active-audits" activeHref="/audit-lab/active">
      <AuditSchedulePanel initialData={schedule} />
    </AuditLabWorkspace>
  )
}
