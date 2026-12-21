import { requireRole } from '@/lib/auth'
import { FRATrackerClient } from '@/components/fra/fra-tracker-client'
import { getFraTrackerRows } from '@/features/fra/query-service'

export default async function FireRiskAssessmentPage({ searchParams }: { searchParams: { store?: string } }) {
  const { profile } = await requireRole(['admin', 'ops', 'client', 'readonly'])
  const stores = await getFraTrackerRows()
  const store = stores.find(row => row.id === searchParams.store)
  return <FRATrackerClient key={store?.id} stores={stores} userRole={profile.role} initialStoreId={store?.id} />
}
