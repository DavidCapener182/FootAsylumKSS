import Link from 'next/link'
import { Activity, ChevronRight } from 'lucide-react'

import type { StatusBadgeTone } from '@/components/ui/status-badge'
import type { DashboardData } from './dashboard-types'
import { clampPercentage, percent, safeNumber, toneMap } from './dashboard-utils'
import { Panel, ProgressBar } from './panel'

export function ComplianceProgressPanel({ data }: { data: DashboardData }) {
  const year = data.auditStats?.year
  const totalStores = safeNumber(data.auditStats?.totalStores)
  const firstAuditsRequired = safeNumber(data.auditStats?.firstAuditsRequired, totalStores)
  const firstAuditsNotRequired = safeNumber(data.auditStats?.firstAuditsNotRequired)
  const audit1Complete = safeNumber(data.auditStats?.firstAuditsComplete)
  const audit2Complete = safeNumber(data.auditStats?.secondAuditsComplete)
  const awaitingSecondAudit = safeNumber(data.complianceTracking?.awaitingSecondAuditCount)
  const fraRequired = safeNumber(data.storesRequiringFRA ?? data.fraStats?.required)
  const fraOverdue = safeNumber(data.fraStats?.overdue)
  const fraDueSoon = safeNumber(data.fraStats?.due)

  return (
    <Panel title={year ? `Audit progress · ${year}` : 'Compliance Progress'} icon={Activity} actionLabel={`${totalStores} stores`}>
      <div className="space-y-2.5 sm:space-y-4">
        <ComplianceProgressRow label="First audits complete" value={audit1Complete} percentage={safeNumber(data.auditStats?.firstAuditPercentage, percent(audit1Complete, firstAuditsRequired))} tone="success" />
        {firstAuditsNotRequired > 0 && <p className="text-xs text-slate-500">{firstAuditsNotRequired} new stores excluded from Audit 1 requirements.</p>}
        {data.auditStats?.awaitingOpening?.map(name => <p key={name} className="text-xs text-slate-600">{name} is awaiting opening.</p>)}
        <ComplianceProgressRow label="Second audits complete" value={audit2Complete} percentage={safeNumber(data.auditStats?.secondAuditPercentage, percent(audit2Complete, totalStores))} tone="success" />
        <ComplianceProgressRow label="Awaiting a second audit" value={awaitingSecondAudit} percentage={percent(awaitingSecondAudit, totalStores)} tone="info" />
        <ComplianceProgressRow label="FRA Required" value={fraRequired} percentage={percent(fraRequired, totalStores)} tone="warning" />
        <ComplianceProgressRow label="FRA Overdue" value={fraOverdue} percentage={percent(fraOverdue, totalStores)} tone="danger" />
        <ComplianceProgressRow label="FRA Due Soon" value={fraDueSoon} percentage={percent(fraDueSoon, totalStores)} tone="warning" />
      </div>

      <Link href="/reports" prefetch={false} className="mt-3 inline-flex items-center text-xs font-semibold text-blue-600 hover:text-blue-800 sm:mt-5 sm:text-sm">
        View full compliance report <ChevronRight className="ml-1 h-4 w-4" />
      </Link>
    </Panel>
  )
}

function ComplianceProgressRow({
  label,
  value,
  percentage,
  tone,
}: {
  label: string
  value: number
  percentage: number
  tone: StatusBadgeTone
}) {
  const barClass = tone === 'muted' ? 'bg-slate-300' : toneMap[tone]?.bar || 'bg-slate-300'

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs sm:mb-2 sm:text-sm">
        <span className="min-w-0 truncate font-medium text-slate-700">{label}</span>
        <span className="flex-shrink-0 font-semibold tabular-nums text-slate-900">
          {value} <span className="text-xs font-medium text-slate-500">({clampPercentage(percentage)}%)</span>
        </span>
      </div>
      <ProgressBar value={percentage} className={barClass} />
    </div>
  )
}
