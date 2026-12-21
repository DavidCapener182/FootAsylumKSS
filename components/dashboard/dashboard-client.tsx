'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import type { UserRole } from '@/lib/auth'
import { can } from '@/lib/role-capabilities'

import { ComplianceByRegionPanel } from './compliance-by-region-panel'
import { ComplianceProgressPanel } from './compliance-progress-panel'
import { DashboardHeader } from './dashboard-header'
import type { DashboardData } from './dashboard-types'
import { normalisePriorityStores } from './dashboard-utils'
import { KpiGrid } from './kpi-grid'
import { NeedsAttentionSection } from './needs-attention-section'
import { PriorityStoresPanel } from './priority-stores-panel'
import { QuickLinksPanel } from './quick-links-panel'
import { RecentActivityPanel } from './recent-activity-panel'
import { UpcomingVisitsPanel } from './upcoming-visits-panel'
import { TodayMobile } from './today-mobile'

const ReportModal = dynamic(
  () => import('./report-modal').then((mod) => mod.ReportModal),
  { ssr: false }
)

interface DashboardClientProps {
  initialData: DashboardData
  userRole: UserRole
  profileName?: string | null
}

export function DashboardClient({ initialData, profileName, userRole }: DashboardClientProps) {
  const data = initialData
  const canPlan = can(userRole, 'manageRoutePlanning')
  const [isReportOpen, setIsReportOpen] = useState(false)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportContent, setReportContent] = useState('')
  const [reportSnapshot, setReportSnapshot] = useState<unknown>(null)
  const [reportGeneratedAt, setReportGeneratedAt] = useState<string | null>(null)

  const handleGenerateReport = async () => {
    setIsReportOpen(true)
    if (!reportContent || !reportSnapshot) {
      setReportLoading(true)
      try {
        const response = await fetch('/api/ai/compliance-report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dashboardData: data }),
        })

        if (!response.ok) throw new Error('Failed to generate report')

        const result = await response.json()
        setReportContent(result.content || '<p>Error generating report. Please check your API configuration.</p>')
        setReportSnapshot(result.snapshot || null)
        setReportGeneratedAt(result.generatedAt || null)
      } catch (error) {
        console.error('Error generating report:', error)
        setReportContent('<p>Error generating report. Please check your API configuration.</p>')
        setReportSnapshot(null)
        setReportGeneratedAt(null)
      } finally {
        setReportLoading(false)
      }
    }
  }

  return (
    <>
    <TodayMobile data={data} profileName={profileName} userRole={userRole} />
    <div className="dashboard-workspace hidden min-h-full bg-slate-50 md:block">
      {isReportOpen ? (
        <ReportModal
          isOpen={isReportOpen}
          onClose={() => setIsReportOpen(false)}
          content={reportContent}
          isLoading={reportLoading}
          snapshot={reportSnapshot as any}
          generatedAt={reportGeneratedAt}
        />
      ) : null}

      <DashboardHeader onGenerateReport={can(userRole, 'manageAudits') ? handleGenerateReport : undefined} reportLoading={reportLoading} />

      <div className="space-y-3 px-3 py-3 pb-28 sm:space-y-6 sm:px-6 sm:py-5 sm:pb-5 lg:px-8">
        <div className="overview-overview-grid">
          <KpiGrid data={data} />
          <NeedsAttentionSection data={data} canPlan={canPlan} />
        </div>

        <div className="grid gap-3 md:gap-6 xl:grid-cols-12">
          <div className="xl:col-span-6">
            <ComplianceProgressPanel data={data} />
          </div>
          <div className="xl:col-span-6">
            <PriorityStoresPanel stores={normalisePriorityStores(data).slice(0, 4)} />
          </div>
          <div className="xl:col-span-12">
            <UpcomingVisitsPanel routes={Array.isArray(data.plannedRoutes) ? data.plannedRoutes : []} />
          </div>
        </div>

        <div className="grid gap-3 md:gap-6 xl:grid-cols-12">
          <div className="xl:col-span-4">
            <RecentActivityPanel activity={Array.isArray(data.recentActivity) ? data.recentActivity : []} />
          </div>
          <div className="xl:col-span-4">
            <ComplianceByRegionPanel data={data} />
          </div>
          <div className="xl:col-span-4">
            <QuickLinksPanel canPlan={canPlan} year={data.auditStats?.year} />
          </div>
        </div>
      </div>
    </div>
    </>
  )
}
