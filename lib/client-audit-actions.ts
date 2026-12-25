import 'server-only'
import type { UserProfile } from '@/lib/auth'
import { isHistoricalStoreAction } from '@/lib/actions/action-history'
import { getClientDocumentStores } from '@/lib/client-documents'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export async function getClientAuditActions(profile: UserProfile, view: 'current' | 'history' = 'current') {
  if (profile.role !== 'area_manager' || profile.account_status !== 'active') return []
  const stores = await getClientDocumentStores(profile)
  if (!stores.length) return []
  const byId = new Map(stores.map(store => [store.id, store]))
  // A finding can leave the current queue before its due date without being completed.
  const history = view === 'history'
  const { data, error } = await createAdminSupabaseClient()
    .from(history ? 'fa_store_actions' : 'fa_current_store_actions')
    .select('id,store_id,title,description,priority,due_date,status,source_audit_number,source_audit_date,active_until')
    .in('store_id', stores.map(store => store.id))
    .order(history ? 'source_audit_date' : 'due_date', { ascending: !history, nullsFirst: false })
  if (error) throw new Error('Unable to load your store audit actions')
  return (data || []).filter(row => byId.has(row.store_id) && isHistoricalStoreAction(row) === history).map(row => ({
    ...row, storeName: byId.get(row.store_id)!.store_name, storeCode: byId.get(row.store_id)!.store_code,
  }))
}
