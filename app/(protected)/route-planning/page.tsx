import { requireRole } from '@/lib/auth'
import { RoutePlanningClient } from '@/components/route-planning/route-planning-client'
import { getRouteExtras, getRoutePlanningData } from '@/features/routes/query-service'
import { defaultPlanningYear, planningToday } from '@/lib/route-planning-round'

export default async function RoutePlanningPage({ searchParams }: { searchParams: { year?: string } }) {
  await requireRole(['admin', 'ops'])
  const data = await getRoutePlanningData()
  const today = planningToday()
  const year = defaultPlanningYear(data.stores, today, searchParams.year)
  const extras = await getRouteExtras(data.stores, year)
  return <RoutePlanningClient key={year} initialData={data} extras={extras} year={year} today={today} />
}
