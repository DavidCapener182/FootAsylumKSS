'use client'

import { useMemo, useState } from 'react'
import { auditRowsForYear } from '@/lib/audit/year-view'
import { auditLabel, auditPairLabel } from '@/lib/audit/cycles'
import { cycleRecords, type CycleRecord } from '@/lib/audit/cycle-records'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AuditTable, AuditRow } from './audit-table'
import { AuditLeagueTable } from './audit-league-table'
import { AuditImprovementTable } from './audit-improvement-table'
import { AuditStatsCards } from './audit-stats-cards'
import { ClipboardCheck, Download, Map, TrendingUp, Trophy } from 'lucide-react'
import { UserRole } from '@/lib/auth'

interface AuditTrackerClientProps {
  initialYear?: number
  history?: CycleRecord[]
  stores: AuditRow[]
  userRole: UserRole
}

export function AuditTrackerClient({ stores, userRole, history = [], initialYear }: AuditTrackerClientProps) {
  const [activeView, setActiveView] = useState<'by-area' | 'league' | 'improved'>('by-area')
  const [areaFilter, setAreaFilter] = useState<string>('all')
  const currentYear = new Date().getFullYear()
  const years = useMemo(() => [...new Set([currentYear, currentYear + 1, ...cycleRecords(stores, history).map(record => record.audit_year)])].sort((a, b) => b - a), [stores, history, currentYear])
  const [year, setYear] = useState(initialYear && years.includes(initialYear) ? initialYear : currentYear)
  const visibleStores = useMemo(() => auditRowsForYear(stores, history, year, currentYear), [stores, history, year, currentYear])
  const yearFilter = <select aria-label="Audit year" value={year} onChange={event => setYear(Number(event.target.value))}
    className="h-11 min-h-11 w-full max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:w-56 sm:text-sm sm:shrink-0">
    {years.map(value => <option key={value} value={value}>{auditPairLabel(value)}</option>)}
  </select>


  return (
    <div className="max-w-full space-y-4 overflow-x-hidden md:space-y-6 md:px-6 md:py-5 lg:px-8">
      <div className="workspace-intro min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
        <div className="space-y-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-lime-700 md:text-xs">
                <ClipboardCheck size={14} />
                Compliance Monitoring
              </div>
              <h1 className="workspace-title text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Audit Tracker</h1>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">
                Choose a year to see each store’s visits and scores.
              </p>
            </div>
            <form action="/api/reports/audits" method="GET" className="w-full sm:w-auto">
              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 sm:w-auto"
              >
                <Download size={16} aria-hidden="true" />
                Export SafeHub History CSV
              </button>
            </form>
          </div>

          <div className="min-w-0">
            <AuditStatsCards stores={visibleStores} selectedArea={areaFilter} />
          </div>
        </div>
      </div>

      <div className="max-w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:rounded-3xl">
        <Tabs value={activeView} onValueChange={(value) => setActiveView(value as 'by-area' | 'league' | 'improved')} className="w-full">
          <div className="border-b border-slate-100 p-4 md:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1">
                <h2 className="text-lg font-bold text-slate-800 md:text-xl">Detailed Audit Reports</h2>
                <p className="text-sm leading-5 text-slate-500">The first and second visits in {year} are recorded as {auditLabel(year, 1)} and {auditLabel(year, 2)}.</p>
              </div>
              <TabsList className="grid h-auto min-h-[44px] w-full min-w-0 grid-cols-3 rounded-2xl bg-slate-100 p-1 lg:w-auto lg:min-w-[500px] lg:rounded-xl">
                <TabsTrigger
                  value="by-area"
                  className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl px-2 text-xs font-bold text-slate-500 transition-all data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm sm:gap-2 sm:text-sm"
                >
                  <Map className="h-4 w-4 shrink-0" />
                  <span className="truncate">By Area</span>
                </TabsTrigger>
                <TabsTrigger
                  value="league"
                  className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl px-2 text-xs font-bold text-slate-500 transition-all data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm sm:gap-2 sm:text-sm"
                >
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span className="truncate sm:hidden">League</span>
                  <span className="hidden truncate sm:inline">League Table</span>
                </TabsTrigger>
                <TabsTrigger
                  value="improved"
                  className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl px-2 text-xs font-bold text-slate-500 transition-all data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm sm:gap-2 sm:text-sm"
                >
                  <TrendingUp className="h-4 w-4 shrink-0" />
                  <span className="truncate sm:hidden">Improved</span>
                  <span className="hidden truncate sm:inline">Most Improved</span>
                </TabsTrigger>
              </TabsList>
            </div>
          </div>

          <div className="min-w-0 p-3 sm:p-4 md:p-6">
            <TabsContent value="by-area" className="mt-0">
              <AuditTable rows={visibleStores} yearFilter={yearFilter} auditYear={year} userRole={userRole} areaFilter={areaFilter} onAreaFilterChange={setAreaFilter} />
            </TabsContent>

            <TabsContent value="league" className="mt-0">
              <AuditLeagueTable
                rows={visibleStores} yearFilter={yearFilter} auditYear={year}
                userRole={userRole}
                areaFilter={areaFilter}
                onAreaFilterChange={setAreaFilter}
              />
            </TabsContent>

            <TabsContent value="improved" className="mt-0">
              <AuditImprovementTable
                rows={visibleStores} yearFilter={yearFilter} auditYear={year}
                userRole={userRole}
                areaFilter={areaFilter}
                onAreaFilterChange={setAreaFilter}
              />
            </TabsContent>
          </div>
        </Tabs>
        </div>
    </div>
  )
}
