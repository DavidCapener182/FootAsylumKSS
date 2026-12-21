'use client'

import { AUDIT_PASS_MARK } from '@/lib/audit/thresholds'
import { AuditRevisits } from '@/components/stores/audit-revisits'
import { WorkspaceMetrics } from '@/components/product/workspace-metrics'
import Link from 'next/link'
import { isHistoricalStoreAction } from '@/lib/actions/action-history'
import { useRouter } from 'next/navigation'
import { useCallback, useMemo, useState } from 'react'
import { getFRAPDFDownloadUrl } from '@/app/actions/fra-pdfs'
import { PDFViewerModal } from '@/components/shared/pdf-viewer-modal'
import { SavedFraPdfViewer } from '@/components/fra/saved-fra-pdf-viewer'
import { format } from 'date-fns'
import {
  StoreCrmDisplayContact,
  StoreCrmPanel,
  StoreCrmContact,
  StoreCrmNote,
  StoreCrmTrackerEntry,
} from '@/components/stores/store-crm-panel'
import { StoreActionsModal } from '@/components/audit/store-actions-modal'
import { AuditRow } from '@/components/audit/audit-table-helpers'
import {
  calculateNextDueDate,
  getDaysUntilDue,
  getFRAStatus,
  statusBadge as renderFRAStatusBadge,
  storeNeedsFRA,
} from '@/components/fra/fra-table-helpers'
import { StatusBadge } from '@/components/shared/status-badge'
import { UserRole } from '@/lib/auth'
import {
  getAuditLifecycle,
  getOpenActions,
  getOverdueActions,
  getStoreComplianceSummary,
} from '@/lib/compliance-ui'
import { getStoreActionListTitle } from '@/lib/store-action-titles'
import { getInternalAreaDisplayName, getReportingAreaDisplayName } from '@/lib/areas'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  AlertCircle,
  Calendar,
  ChevronRight,
  CheckCircle2,
  CheckSquare2,
  ClipboardList,
  Clock,
  ExternalLink,
  Flame,
  MapPin,
  ShieldCheck,
  Store,
  TrendingUp,
} from 'lucide-react'

interface StoreDetailWorkspaceProps {
  initialTab?: string
  store: any
  incidents: any[]
  actions: any[]
  userRole: UserRole
  crmData: {
    contacts: StoreCrmContact[]
    notes: StoreCrmNote[]
    trackerEntries: StoreCrmTrackerEntry[]
    userMap: Record<string, string | null>
    isAvailable: boolean
    unavailableMessage: string | null
  }
  canEdit: boolean
}

function getScoreColor(score: number) {
  if (score >= 90) return 'text-green-700'
  if (score >= AUDIT_PASS_MARK) return 'text-amber-600'
  return 'text-red-600'
}

function getSeverityIndexLabel(openIncidents: any[]) {
  const severities = openIncidents
    .map((incident) => String(incident.severity || '').toLowerCase())
    .filter(Boolean)

  if (severities.some((severity) => severity === 'critical' || severity === 'high')) {
    return { label: 'High', className: 'text-red-500' }
  }
  if (severities.some((severity) => severity === 'medium')) {
    return { label: 'Medium', className: 'text-amber-500' }
  }
  return { label: 'Low', className: 'text-green-500' }
}

function formatActionDate(value: string | null | undefined): string {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '—'
  return format(parsed, 'dd MMM yyyy')
}

function getActionStatusTone(status: string | null | undefined): string {
  const normalized = String(status || '').toLowerCase()
  if (normalized === 'complete') return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  if (normalized === 'cancelled') return 'border-slate-200 bg-slate-100 text-slate-600'
  return 'border-blue-200 bg-blue-50 text-blue-700'
}

function getActionPriorityTone(priority: string | null | undefined): string {
  const normalized = String(priority || '').toLowerCase()
  if (normalized === 'urgent') return 'border-rose-200 bg-rose-50 text-rose-700'
  if (normalized === 'high') return 'border-amber-200 bg-amber-50 text-amber-700'
  if (normalized === 'low') return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  return 'border-slate-200 bg-slate-100 text-slate-700'
}

export function StoreDetailWorkspace({ store, incidents, actions, userRole, crmData, canEdit, initialTab = 'overview' }: StoreDetailWorkspaceProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState(initialTab)
  const [storeActionsModalOpen, setStoreActionsModalOpen] = useState(false)
  const [fraOpen, setFraOpen] = useState(false)
  const getFraUrl = useCallback(() => getFRAPDFDownloadUrl(null, undefined, store.id), [store.id])
  const openFra = store.fire_risk_assessment_pdf_path && (
    <Button type="button" variant="outline" className="mt-3 min-h-11 w-full px-2 text-xs sm:w-auto" onClick={() => setFraOpen(true)}>
      Open FRA PDF
    </Button>
  )
  const [actionsMessage, setActionsMessage] = useState<string | null>(null)

  const ongoingIncidents = useMemo(
    () => incidents.filter((incident) => !['closed', 'cancelled'].includes(String(incident.status || '').toLowerCase())),
    [incidents]
  )

  const completedIncidents = useMemo(
    () => incidents.filter((incident) => String(incident.status || '').toLowerCase() === 'closed'),
    [incidents]
  )

  const ongoingActions = useMemo(
    () => actions.filter((action) => !isHistoricalStoreAction(action)),
    [actions]
  )

  const completedActions = useMemo(
    () => actions.filter((action) => String(action.status || '').toLowerCase() === 'complete'),
    [actions]
  )
  const directStoreActions = useMemo(
    () => actions.filter((action) => action.source_type === 'store'),
    [actions]
  )
  const incidentLinkedActions = useMemo(
    () => actions.filter((action) => action.source_type !== 'store'),
    [actions]
  )

  const complianceScores = useMemo(
    () =>
      [
        store.compliance_audit_1_overall_pct,
        store.compliance_audit_2_overall_pct,
        store.compliance_audit_3_overall_pct,
      ].filter((score): score is number => score !== null && score !== undefined),
    [
      store.compliance_audit_1_overall_pct,
      store.compliance_audit_2_overall_pct,
      store.compliance_audit_3_overall_pct,
    ]
  )

  const averageCompliance =
    complianceScores.length > 0
      ? complianceScores.reduce((sum, score) => sum + score, 0) / complianceScores.length
      : null

  const auditEntries = useMemo(() => {
    const rows = [1, 2, 3]
      .map((auditNumber) => ({
        auditNumber,
        score: store[`compliance_audit_${auditNumber}_overall_pct`] as number | null,
        date: store[`compliance_audit_${auditNumber}_date`] as string | null,
      }))
      .filter((row) => row.score !== null && row.score !== undefined)

    return rows.sort((a, b) => {
      const aTime = a.date ? new Date(a.date).getTime() : 0
      const bTime = b.date ? new Date(b.date).getTime() : 0
      if (aTime !== bTime) return bTime - aTime
      return b.auditNumber - a.auditNumber
    })
  }, [store])

  const latestAuditScore = auditEntries[0]?.score ?? averageCompliance ?? null
  const auditLifecycle = useMemo(() => getAuditLifecycle(store), [store])
  const needsFRA = storeNeedsFRA({
    id: store.id,
    region: store.region || null,
    store_code: store.store_code || null,
    store_name: store.store_name,
    is_active: Boolean(store.is_active),
    compliance_audit_1_date: store.compliance_audit_1_date || null,
    compliance_audit_2_date: store.compliance_audit_2_date || null,
    fire_risk_assessment_date: store.fire_risk_assessment_date || null,
    fire_risk_assessment_pdf_path: store.fire_risk_assessment_pdf_path || null,
    fire_risk_assessment_notes: store.fire_risk_assessment_notes || null,
    fire_risk_assessment_pct: store.fire_risk_assessment_pct ?? null,
    fire_risk_assessment_rating: store.fire_risk_assessment_rating || null,
    has_signed_studio_fra: store.has_signed_studio_fra,
  })
  const fraStatus = getFRAStatus(store.fire_risk_assessment_date || null, needsFRA)
  const fraDaysUntilDue = getDaysUntilDue(store.fire_risk_assessment_date || null)
  const fraNextDueDate = calculateNextDueDate(store.fire_risk_assessment_date || null)

  const fullAddress = [store.address_line_1, store.city, store.postcode].filter(Boolean).join(', ')
  const mapsSearchUrl = fullAddress
    ? `https://www.google.com/maps?q=${encodeURIComponent(fullAddress)}&output=embed`
    : null
  const mapsNavigationUrl = fullAddress
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fullAddress)}`
    : null

  const actionResolutionPct = actions.length > 0 ? Math.round((completedActions.length / actions.length) * 100) : 0
  const overdueActions = useMemo(() => getOverdueActions(actions), [actions])
  const nextOpenAction = useMemo(() => {
    return getOpenActions(actions).sort((a, b) => {
      const aTime = a?.due_date ? new Date(a.due_date).getTime() : Number.POSITIVE_INFINITY
      const bTime = b?.due_date ? new Date(b.due_date).getTime() : Number.POSITIVE_INFINITY
      return aTime - bTime
    })[0] || null
  }, [actions])
  const complianceLevel = getStoreComplianceSummary({
    latestAuditScore,
    fraStatus,
    overdueActionCount: overdueActions.length,
    openActionCount: ongoingActions.length,
    auditLifecycleStatus: auditLifecycle.status,
  })
  const severityIndex = getSeverityIndexLabel(ongoingIncidents)
  const canCreateStoreActions = userRole === 'admin' || userRole === 'ops'
  const supplementalContacts = useMemo<StoreCrmDisplayContact[]>(() => {
    if (!store.reporting_area_manager_name && !store.reporting_area_manager_email) {
      return []
    }

    return [
      {
        id: `reporting-area-manager-${store.id}`,
        contact_name: store.reporting_area_manager_name || 'Area Manager',
        job_title: store.reporting_area
          ? `Area Manager • ${getReportingAreaDisplayName(store.reporting_area)}`
          : 'Area Manager',
        email: store.reporting_area_manager_email || null,
        phone: null,
        preferred_method: store.reporting_area_manager_email ? 'email' : null,
        is_primary: false,
        notes: null,
        created_by_user_id: '',
        created_at: '',
        badgeLabel: 'Area Manager',
        isReadOnly: true,
      },
    ]
  }, [
    store.id,
    store.reporting_area,
    store.reporting_area_manager_email,
    store.reporting_area_manager_name,
  ])

  const storeActionsModalRow = useMemo<AuditRow>(
    () => ({
      id: store.id,
      region: store.region || null,
      store_code: store.store_code || null,
      store_name: store.store_name,
      is_active: Boolean(store.is_active),
      compliance_audit_1_date: store.compliance_audit_1_date || null,
      compliance_audit_1_overall_pct: store.compliance_audit_1_overall_pct ?? null,
      action_plan_1_sent: store.action_plan_1_sent ?? null,
      compliance_audit_1_pdf_path: store.compliance_audit_1_pdf_path || null,
      compliance_audit_2_date: store.compliance_audit_2_date || null,
      compliance_audit_2_overall_pct: store.compliance_audit_2_overall_pct ?? null,
      action_plan_2_sent: store.action_plan_2_sent ?? null,
      compliance_audit_2_pdf_path: store.compliance_audit_2_pdf_path || null,
      compliance_audit_3_date: store.compliance_audit_3_date || null,
      compliance_audit_3_overall_pct: store.compliance_audit_3_overall_pct ?? null,
      action_plan_3_sent: store.action_plan_3_sent ?? null,
      area_average_pct: store.area_average_pct ?? null,
      total_audits_to_date: store.total_audits_to_date ?? null,
      fire_risk_assessment_date: store.fire_risk_assessment_date || null,
      fire_risk_assessment_pdf_path: store.fire_risk_assessment_pdf_path || null,
      fire_risk_assessment_notes: store.fire_risk_assessment_notes || null,
      fire_risk_assessment_pct: store.fire_risk_assessment_pct ?? null,
    }),
    [store]
  )

  const handleStoreActionsCreated = (count: number, storeName: string) => {
    setActionsMessage(
      count === 1
        ? `1 action created for ${storeName}.`
        : `${count} actions created for ${storeName}.`
    )
    router.refresh()
  }

  return (
    <div className="workspace-page-inset space-y-3 sm:space-y-6">
      <nav className="flex items-center gap-2 text-xs text-slate-600 sm:text-sm">
        <Link href="/stores" className="transition-colors hover:text-blue-600">
          Stores / CRM
        </Link>
        <ChevronRight size={14} />
        <span className="font-medium text-slate-900">{store.store_name}</span>
      </nav>

      <div className="workspace-intro overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
        <div className="flex flex-col items-start justify-between gap-3 p-3 sm:gap-5 sm:p-5 md:p-0">
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 sm:h-16 sm:w-16 sm:rounded-2xl">
              <Store size={24} />
            </div>
            <div>
              <div className="mb-1 flex flex-wrap items-center gap-2 sm:gap-3">
                <h1 className="workspace-title text-xl font-bold tracking-tight sm:text-2xl md:text-3xl">{store.store_name}</h1>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    store.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {store.is_active ? 'Active' : 'Inactive'}
                </span>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${complianceLevel.className}`}>
                  <span className={`h-2 w-2 rounded-full ${complianceLevel.dotClassName}`} />
                  {complianceLevel.label} · {complianceLevel.summary}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 sm:gap-3 sm:text-sm">
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                  {store.store_code || 'No code'}
                </span>
                <span className="font-medium">
                  Region: {getInternalAreaDisplayName(store.region, { fallback: 'Unassigned', includeCode: false })}
                </span>
              </div>
              {store.reporting_area && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-600">
                    Reporting Area: {getReportingAreaDisplayName(store.reporting_area)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <WorkspaceMetrics className="w-full" label="Store compliance overview" items={[
            { label: 'Latest audit', value: typeof latestAuditScore === 'number' ? `${latestAuditScore.toFixed(1)}%` : '—' },
            { label: 'Open actions', value: ongoingActions.length, attention: overdueActions.length > 0 },
            { label: 'FRA', value: renderFRAStatusBadge(fraStatus, fraDaysUntilDue) },
          ]} />
        </div>
      </div>

      <div className="no-scrollbar flex gap-4 overflow-x-auto border-b border-slate-200 sm:gap-8">
        {['Overview', 'Store CRM', 'Store Actions', 'Operational Data', 'Incidents & Safety', 'Audit History'].map((tab) => {
          const value = tab.toLowerCase()
          const isActive = activeTab === value

          return (
            <button
              key={tab}
              onClick={() => setActiveTab(value)}
              className={`relative whitespace-nowrap pb-3 text-sm font-semibold transition-all sm:pb-4 ${
                isActive ? 'text-[#334e27]' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
              {isActive ? <div className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#334e27]" /> : null}
            </button>
          )
        })}
      </div>

      {activeTab === 'overview' ? (
        <div className="space-y-3 sm:space-y-6">
          <div className="grid grid-cols-2 gap-2 sm:gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Overall Compliance</p>
                  <p className="mt-1 text-xl font-black text-slate-900 sm:mt-2 sm:text-2xl">{complianceLevel.label}</p>
                  <p className="mt-1 hidden text-sm text-slate-500 sm:block">{complianceLevel.summary}</p>
                </div>
                <ShieldCheck className="h-6 w-6 text-slate-600 sm:h-8 sm:w-8" />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Audit Lifecycle</p>
                  <div className="mt-2">
                    <StatusBadge type="audit" status={auditLifecycle.status} label={auditLifecycle.label} />
                  </div>
                  <p className="mt-2 hidden text-sm text-slate-500 sm:block">{auditLifecycle.description}</p>
                </div>
                <ClipboardList className="h-6 w-6 text-blue-400 sm:h-8 sm:w-8" />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Fire Risk Assessment</p>
                  <div className="mt-2">{renderFRAStatusBadge(fraStatus, fraDaysUntilDue)}</div>
                  {store.fire_risk_assessment_date && (
                    <p className="mt-2 text-xs text-slate-600">{formatActionDate(store.fire_risk_assessment_date)}</p>
                  )}
                  <p className="mt-2 hidden text-sm text-slate-500 sm:block">
                    {fraStatus === 'required'
                      ? 'No FRA has been recorded after audit activity.'
                      : fraNextDueDate
                        ? `Next review ${formatActionDate(fraNextDueDate.toISOString())}.`
                        : 'No review date available.'}
                  </p>
                </div>
                <Flame className="hidden h-8 w-8 text-orange-400 sm:block" />
              </div>
              {openFra}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Action Control</p>
                  <p className={`mt-1 text-xl font-black sm:mt-2 sm:text-2xl ${overdueActions.length > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                    {overdueActions.length}
                  </p>
                  <p className="mt-1 hidden text-sm text-slate-500 sm:block">
                    {overdueActions.length === 1 ? 'overdue action' : 'overdue actions'} · {ongoingActions.length} open
                  </p>
                </div>
                <CheckSquare2 className="h-6 w-6 text-emerald-400 sm:h-8 sm:w-8" />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between gap-3 sm:mb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 sm:text-lg">Compliance Priorities</h3>
                  <p className="hidden text-sm text-slate-500 sm:block">The next items that need operational attention for this store.</p>
                </div>
                <TrendingUp className="h-5 w-5 text-slate-600" />
              </div>
              <div className="divide-y divide-slate-100">
                {[
                  {
                    title: overdueActions.length > 0 ? 'Close overdue actions' : 'Action status under control',
                    body: overdueActions.length > 0
                      ? `${overdueActions.length} action${overdueActions.length === 1 ? '' : 's'} past due date.`
                      : `${ongoingActions.length} open action${ongoingActions.length === 1 ? '' : 's'} currently tracked.`,
                    tone: overdueActions.length > 0 ? 'text-rose-700' : 'text-emerald-700',
                  },
                  {
                    title: auditLifecycle.label,
                    body: auditLifecycle.description,
                    tone: auditLifecycle.status === 'second_audit_required' ? 'text-orange-700' : 'text-slate-700',
                  },
                  {
                    title: fraStatus === 'overdue' ? 'FRA overdue' : fraStatus === 'due' ? 'FRA due soon' : fraStatus === 'required' ? 'FRA required' : 'FRA status current',
                    body: fraStatus === 'required'
                      ? 'Complete and upload the first FRA for this audited store.'
                      : fraNextDueDate
                        ? `Review date: ${formatActionDate(fraNextDueDate.toISOString())}.`
                        : 'No FRA review date available.',
                    tone: fraStatus === 'overdue' ? 'text-rose-700' : fraStatus === 'due' || fraStatus === 'required' ? 'text-orange-700' : 'text-emerald-700',
                  },
                ].map((item) => (
                  <div key={item.title} className="py-3 first:pt-0 last:pb-0 sm:py-4">
                    <p className={`text-sm font-bold ${item.tone}`}>{item.title}</p>
                    <p className="mt-1 text-sm text-slate-600">{item.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5">
              <h3 className="text-base font-bold text-slate-900 sm:text-lg">Store Summary</h3>
              <div className="mt-3 space-y-2.5 text-sm sm:mt-4 sm:space-y-3">
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
                  <span className="text-slate-500">Latest audit</span>
                  <span className="font-bold text-slate-900">{typeof latestAuditScore === 'number' ? `${latestAuditScore.toFixed(1)}%` : '—'}</span>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
                  <span className="text-slate-500">Audit average</span>
                  <span className="font-bold text-slate-900">{typeof averageCompliance === 'number' ? `${averageCompliance.toFixed(1)}%` : '—'}</span>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
                  <span className="text-slate-500">Next action due</span>
                  <span className="font-bold text-slate-900">{nextOpenAction ? formatActionDate(nextOpenAction.due_date) : '—'}</span>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
                  <span className="text-slate-500">Open incidents</span>
                  <span className="font-bold text-slate-900">{ongoingIncidents.length}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Action resolution</span>
                  <span className="font-bold text-slate-900">{actionResolutionPct}%</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'store crm' ? (
        <StoreCrmPanel
          storeId={store.id}
          canEdit={canEdit}
          contacts={crmData.contacts}
          supplementalContacts={supplementalContacts}
          notes={crmData.notes}
          trackerEntries={crmData.trackerEntries}
          userMap={crmData.userMap}
          isAvailable={crmData.isAvailable}
          unavailableMessage={crmData.unavailableMessage}
          safetyCompliancePct={latestAuditScore ?? 0}
          actionResolutionPct={actionResolutionPct}
        />
      ) : null}

      {activeTab === 'store actions' ? (
        <div className="space-y-3 sm:space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 sm:text-lg">Store Actions</h3>
                <p className="hidden text-sm text-slate-500 sm:block">
                  Second-audit PDF findings are added automatically. Review current actions or open their history.
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  {directStoreActions.length} direct store actions • {incidentLinkedActions.length} incident-linked actions
                </p>
              </div>
              <Button
                type="button"
                onClick={() => setStoreActionsModalOpen(true)}
                disabled={!canCreateStoreActions}
                className="w-full sm:w-auto"
              >
                Review Store Actions
              </Button>
            </div>
            {!canCreateStoreActions ? (
              <p className="mt-3 text-xs text-amber-700">
                You have read-only access. Ask an admin or ops user to create store actions.
              </p>
            ) : null}
            {actionsMessage ? (
              <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                {actionsMessage}
              </div>
            ) : null}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
            <div className="border-b border-slate-200 bg-slate-50/50 px-3 py-3 sm:px-6 sm:py-4">
              <h4 className="font-bold text-slate-900">Current Actions</h4>
              <Link href={`/actions?view=history&q=${encodeURIComponent(store.store_name)}`} className="mt-2 inline-block text-sm underline underline-offset-4">View completed and expired actions in history</Link>
            </div>
            <div className="divide-y divide-slate-100">
              {ongoingActions.length === 0 ? (
                <div className="p-3 text-sm text-slate-500 sm:p-6">No current actions for this store.</div>
              ) : (
                ongoingActions.map((action) => (
                  <div key={action.id} className="space-y-2.5 p-3 sm:space-y-3 sm:p-5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm font-semibold text-slate-900">
                        {action.source_type === 'store' ? getStoreActionListTitle(action) : action.title || 'Untitled action'}
                      </p>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={action.source_type === 'store'
                            ? 'border-violet-200 bg-violet-50 text-violet-700'
                            : 'border-sky-200 bg-sky-50 text-sky-700'}
                        >
                          {action.source_type === 'store' ? 'Store' : 'Incident'}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={getActionPriorityTone(action.priority)}
                        >
                          {String(action.priority || 'medium')}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={getActionStatusTone(action.status)}
                        >
                          {String(action.status || 'open').replace('_', ' ')}
                        </Badge>
                      </div>
                    </div>

                    {action.description ? (
                      <p className="text-sm text-slate-600">{action.description}</p>
                    ) : null}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>Due: {formatActionDate(action.due_date)}</span>
                      {action.completed_at ? <span>Completed: {formatActionDate(action.completed_at)}</span> : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'operational data' ? (
        <div className="grid grid-cols-1 gap-3 sm:gap-6 md:grid-cols-12 md:gap-8">
          <div className="flex h-[360px] flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:h-[500px] sm:rounded-2xl sm:p-6 md:col-span-8">
            <div className="mb-3 flex items-start justify-between gap-3 sm:mb-6">
              <div>
                <h3 className="text-base font-bold sm:text-lg">Location Details</h3>
                <p className="text-sm text-slate-500">{fullAddress || 'No address available'}</p>
              </div>
              {mapsNavigationUrl ? (
                <a
                  href={mapsNavigationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-sm font-bold text-blue-600 hover:underline"
                >
                  <ExternalLink size={14} /> Open in Maps
                </a>
              ) : null}
            </div>

            <div className="relative flex-1 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              {mapsSearchUrl ? (
                <iframe
                  src={mapsSearchUrl}
                  width="100%"
                  height="100%"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-full w-full"
                  title={`${store.store_name} map`}
                />
              ) : (
                <div className="absolute inset-0 opacity-40 [background-size:20px_20px] bg-[radial-gradient(#94a3b8_1px,transparent_1px)]" />
              )}
            </div>
          </div>

          <div className="space-y-3 sm:space-y-6 md:col-span-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-6">
              <h3 className="mb-3 text-base font-bold sm:mb-4 sm:text-lg">Audit Performance</h3>
              <div className="rounded-xl border border-green-100 bg-green-50 p-3 text-center sm:rounded-2xl sm:p-4">
                <p className="mb-1 text-xs font-bold uppercase tracking-widest text-green-600">Latest Audit Score</p>
                <p className={`text-3xl font-black sm:text-5xl ${typeof latestAuditScore === 'number' ? getScoreColor(latestAuditScore) : 'text-slate-700'}`}>
                  {typeof latestAuditScore === 'number' ? `${latestAuditScore.toFixed(2)}%` : '—'}
                </p>
                {auditEntries[0]?.date ? (
                  <div className="mt-4 flex items-center justify-center gap-2 text-xs font-medium text-green-600">
                    <Calendar size={14} /> {format(new Date(auditEntries[0].date), 'MMM d, yyyy')}
                  </div>
                ) : null}
              </div>

              <div className="mt-3 space-y-3 sm:mt-6 sm:space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-sm text-slate-500">Historical Average</span>
                  <span className="text-sm font-bold">
                    {typeof averageCompliance === 'number' ? `${averageCompliance.toFixed(2)}%` : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Audit Completion</span>
                  <span className="text-sm font-bold text-blue-600">
                    {auditEntries.length > 0 ? 'On Schedule' : 'No Audits Logged'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'incidents & safety' ? (
        <div className="space-y-3 sm:space-y-6">
          <div className="grid grid-cols-3 gap-2 sm:gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-6">
              <p className="mb-1 text-xs font-bold uppercase text-slate-600">Open Cases</p>
              <p className="text-2xl font-bold sm:text-3xl">{ongoingIncidents.length}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-6">
              <p className="mb-1 text-xs font-bold uppercase text-slate-600">Total Reported</p>
              <p className="text-2xl font-bold sm:text-3xl">{incidents.length}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-6">
              <p className="mb-1 text-xs font-bold uppercase text-slate-600">Severity Index</p>
              <p className={`text-2xl font-bold sm:text-3xl ${severityIndex.className}`}>{severityIndex.label}</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/50 px-3 py-3 sm:px-6 sm:py-4">
              <h3 className="font-bold">Closed History</h3>
              <Link href="/reports" className="text-sm font-bold text-blue-600 hover:underline">
                Export Logs
              </Link>
            </div>

            <div className="divide-y divide-slate-100">
              {completedIncidents.length === 0 ? (
                <div className="p-3 text-sm text-slate-500 sm:p-6">No closed incidents available for this store.</div>
              ) : (
                completedIncidents.map((incident) => (
                  <div key={incident.id} className="flex flex-col gap-3 p-3 transition-colors hover:bg-slate-50 sm:flex-row sm:gap-6 sm:p-6">
                    <div className="shrink-0">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                        <AlertCircle size={20} />
                      </div>
                    </div>
                    <div className="flex-1">
                      <div className="mb-2 flex justify-between gap-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono font-bold text-slate-600">
                          {incident.reference_no}
                        </span>
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          <Clock size={12} />{' '}
                          {incident.closed_at
                            ? format(new Date(incident.closed_at), 'dd MMM yyyy')
                            : format(new Date(incident.occurred_at), 'dd MMM yyyy')}
                        </span>
                      </div>
                      <p className="text-sm font-medium leading-relaxed text-slate-700">{incident.summary}</p>
                    </div>
                    <div className="shrink-0">
                      <Link
                        href={`/incidents/${incident.id}`}
                        className="whitespace-nowrap rounded border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600 shadow-sm transition-all hover:bg-white"
                      >
                        View Details
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'audit history' ? (
        <div className="grid grid-cols-1 gap-3 sm:gap-6 lg:grid-cols-2">
          <AuditRevisits storeId={store.id} canUpload={canEdit} />
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-6">
            <h3 className="mb-3 text-base font-bold sm:mb-4 sm:text-lg">Audit Timeline</h3>
            <div className="space-y-3">
              {auditEntries.length === 0 ? (
                <p className="text-sm text-slate-500">No audit rounds logged yet.</p>
              ) : (
                auditEntries.map((audit) => (
                  <div key={audit.auditNumber} className="rounded-xl border border-slate-100 p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold text-slate-900">Audit {audit.auditNumber}</p>
                      <p className={`text-lg font-bold ${getScoreColor(audit.score || 0)}`}>
                        {typeof audit.score === 'number' ? `${audit.score.toFixed(2)}%` : '—'}
                      </p>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {audit.date ? format(new Date(audit.date), 'dd MMM yyyy') : 'No date recorded'}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-6">
            <h3 className="mb-3 text-base font-bold sm:mb-4 sm:text-lg">Compliance Snapshot</h3>
            <div className="space-y-3 sm:space-y-4">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 sm:p-4">
                <p className="text-xs uppercase tracking-wide text-slate-500">Fire Risk Assessment</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {store.fire_risk_assessment_rating || (typeof store.fire_risk_assessment_pct === 'number'
                    ? `${store.fire_risk_assessment_pct.toFixed(2)}%`
                    : '—')}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {store.fire_risk_assessment_date
                    ? format(new Date(store.fire_risk_assessment_date), 'dd MMM yyyy')
                    : 'No FRA date logged'}
                </p>
                {openFra}
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 sm:p-4">
                <p className="text-xs uppercase tracking-wide text-slate-500">Store Actions</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{actions.length}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {ongoingActions.length} pending • {completedActions.length} completed
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 sm:p-4">
                <p className="text-xs uppercase tracking-wide text-slate-500">Incident Summary</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{incidents.length}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {ongoingIncidents.length} open • {completedIncidents.length} closed
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {fraOpen && (
        <PDFViewerModal
          open={fraOpen}
          onOpenChange={setFraOpen}
          title={`Fire Risk Assessment - ${store.store_name}`}
          pdfUrl={null}
          getDownloadUrl={getFraUrl}
          renderPdf={url => <SavedFraPdfViewer url={url} />}
        />
      )}
      <StoreActionsModal
        open={storeActionsModalOpen}
        onOpenChange={setStoreActionsModalOpen}
        row={storeActionsModalRow}
        userRole={userRole}
        onActionsCreated={handleStoreActionsCreated}
      />
    </div>
  )
}
