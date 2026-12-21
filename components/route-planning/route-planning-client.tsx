'use client'

import type { RevisitAuditStore } from '@/lib/audit/revisit-follow-up'
import { WorkspaceMetrics } from '@/components/product/workspace-metrics'
import { useState, useEffect, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  AlertCircle,
  Calendar,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit2,
  Filter,
  Home,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Store as StoreIcon,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import dynamic from 'next/dynamic'
import {
  bookRoute,
  completeRoute,
  deleteAllRouteOperationalItems,
  deleteAllRouteVisitTimes,
  rescheduleRoute,
  updateManagerHomeAddress,
  updateRoutePlannedDate,
} from '@/app/actions/route-planning'
import { format, isBefore, parseISO, startOfDay } from 'date-fns'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { RouteDirectionsModal } from './route-directions-modal'
import { getReportingAreaDisplayName } from '@/lib/areas'
import { groupPlannedRoutes, type RouteExtras } from '@/features/routes/planned-routes'
import { getRouteStoreArea, getRouteAreaLabel } from '@/lib/route-reporting-areas'
import { cn, getDisplayStoreCode } from '@/lib/utils'
import { canCreateRoute as isRouteCreationReady, getRouteCreationBlocker } from '@/lib/route-creation-eligibility'
import { availableForRoute, revisitInYear, validRouteDate } from '@/lib/route-planning-round'

// Dynamically import the map component to avoid SSR issues
const MapComponent = dynamic(() => import('./map-component'), { ssr: false })

interface Store extends RevisitAuditStore {
  id: string
  store_code: string | null
  store_name: string
  address_line_1: string | null
  city: string | null
  postcode: string | null
  region: string | null
  reporting_area: string | null
  latitude: number | null
  longitude: number | null
  compliance_audit_1_date: string | null
  compliance_audit_1_overall_pct: number | null
  compliance_audit_2_date: string | null
  compliance_audit_2_overall_pct: number | null
  compliance_audit_2_planned_date: string | null
  compliance_audit_2_assigned_manager_user_id: string | null
  route_sequence: number | null
  assigned_manager?: {
    id: string
    full_name: string | null
    home_address: string | null
    home_latitude: number | null
    home_longitude: number | null
  } | null
}

interface StoreWithCoords extends Store {
  latitude: number
  longitude: number
}

interface Profile {
  id: string
  full_name: string | null
  home_address: string | null
  home_latitude: number | null
  home_longitude: number | null
}

interface RoutePlanningClientProps {
  extras: RouteExtras | null
  year: number
  today: string
  initialData: {
    stores: Store[]
    profiles: Profile[]
  }
}

function ExtraStops({ items }: { items?: RouteExtras[string] }) {
  if (!items?.length) return null
  return (
    <ul aria-label="Extra stops" className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-sm text-slate-700">
      {items.map((item, index) => (
        <li key={index} className="flex items-start gap-2">
          <time className="shrink-0 font-semibold tabular-nums">{item.start_time}</time>
          <span className="break-words [overflow-wrap:anywhere]">{item.title}</span>
        </li>
      ))}
    </ul>
  )
}

function getTodayDateInputValue(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

function parsePlannedRouteDate(plannedDate: string | null | undefined): Date | null {
  if (!plannedDate) return null

  const parsedDate = parseISO(plannedDate)
  if (Number.isNaN(parsedDate.getTime())) return null

  return startOfDay(parsedDate)
}

function isPlannedRoutePast(plannedDate: string | null | undefined): boolean {
  const routeDate = parsePlannedRouteDate(plannedDate)
  if (!routeDate) return false

  return isBefore(routeDate, startOfDay(new Date()))
}

function formatPlannedRouteDate(plannedDate: string | null | undefined, pattern = 'dd/MM/yyyy'): string {
  const routeDate = parsePlannedRouteDate(plannedDate)
  if (!routeDate) return '-'

  return format(routeDate, pattern)
}

const routeManagerDisplayNames: Record<string, string> = {
  'callum.keegan': 'Callum Keegan',
  'callum.wright': 'Callum Wright',
  'natalya.bonfield': 'Natalya Bonfield',
}

function getRouteManagerDisplayName(fullName: string | null): string {
  const name = fullName?.trim()
  return routeManagerDisplayNames[name?.toLowerCase() || ''] || name || 'Unknown'
}

export function RoutePlanningClient({ initialData, year, today, extras }: RoutePlanningClientProps) {
  const router = useRouter()
  const currentYear = Number(today.slice(0, 4))
  const firstDate = year === currentYear ? today : `${year}-01-01`
  const [stores, setStores] = useState(initialData.stores)
  const profiles = initialData.profiles
  
  // Update stores when initialData changes (after router.refresh())
  useEffect(() => {
    setStores(initialData.stores)
  }, [initialData])
  const [loading, setLoading] = useState<Record<string, boolean>>({})
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [routeToDelete, setRouteToDelete] = useState<{ key: string; ids: string[]; name: string } | null>(null)
  const [overdueRouteKey, setOverdueRouteKey] = useState<string | null>(null)
  const [dismissedOverdueRouteKeys, setDismissedOverdueRouteKeys] = useState<Set<string>>(new Set())
  const [overdueRouteNewDate, setOverdueRouteNewDate] = useState<string>('')
  const [isOverdueReviewPaused, setIsOverdueReviewPaused] = useState(false)
  const [isResolvingOverdueRoute, setIsResolvingOverdueRoute] = useState(false)
  
  // Route creation state
  const [routeManager, setRouteManager] = useState<string>('')
  const [routeDate, setRouteDate] = useState(year === currentYear ? today : '')
  const checkedDate = validRouteDate(routeDate, year, today) ? routeDate : ''
  const [routeArea, setRouteArea] = useState<string | null>(null)
  const [routeSelectedStores, setRouteSelectedStores] = useState<Set<string>>(new Set())
  const [routeStopLimit, setRouteStopLimit] = useState<number>(3)
  const [maxDriveMinutes, setMaxDriveMinutes] = useState<string>('')
  const [maxRouteHours, setMaxRouteHours] = useState<string>('')
  const [optimizerPriority, setOptimizerPriority] = useState<'balanced' | 'min_drive' | 'tight_cluster'>('balanced')
  const [requireHomeStart, setRequireHomeStart] = useState(true)
  const [requireHomeEnd, setRequireHomeEnd] = useState(true)
  const [optimizationSummary, setOptimizationSummary] = useState<string | null>(null)
  const [routeValidationHint, setRouteValidationHint] = useState<string | null>(null)
  const [isCreatingRoute, setIsCreatingRoute] = useState(false)
  const [isOptimizing, setIsOptimizing] = useState(false)
  const bookingSearch = useRef<HTMLInputElement>(null)
  const [bookingQuery, setBookingQuery] = useState('')
  const [editingRouteGroup, setEditingRouteGroup] = useState<string | null>(null)
  const [selectedRouteForDirections, setSelectedRouteForDirections] = useState<{
    stores: Store[]
    managerHome: { latitude: number; longitude: number; address: string } | null
    managerName: string
    plannedDate: string
    managerUserId: string | null
    region: string | null
  } | null>(null)
  // Track store order for each route group
  const [routeStoreOrder, setRouteStoreOrder] = useState<Record<string, string[]>>({})

  useEffect(() => {
    if (routeSelectedStores.size <= routeStopLimit) return
    const trimmed = Array.from(routeSelectedStores).slice(0, routeStopLimit)
    setRouteSelectedStores(new Set(trimmed))
  }, [routeStopLimit, routeSelectedStores])

  // Get selected manager's home location
  const managerHome = useMemo(() => {
    if (!routeManager) return null
    const manager = profiles.find(p => p.id === routeManager)
    if (!manager || !manager.home_latitude || !manager.home_longitude) return null
    // Convert string coordinates to numbers
    const lat = typeof manager.home_latitude === 'string' 
      ? parseFloat(manager.home_latitude) 
      : manager.home_latitude
    const lng = typeof manager.home_longitude === 'string' 
      ? parseFloat(manager.home_longitude) 
      : manager.home_longitude
    
    if (isNaN(lat) || isNaN(lng)) return null
    
    return {
      latitude: lat,
      longitude: lng,
      address: manager.home_address || 'Manager Home',
    }
  }, [routeManager, profiles])

  // Get unique areas for filter
  const uniqueAreas = useMemo<string[]>(() => {
    const areas = new Set<string>(
      (stores.map(getRouteStoreArea) as string[])
    )
    return Array.from(areas).sort()
  }, [stores])

  // Existing bookings remain in Planned Routes, including overdue visits.
  const storesAvailableForPlanning = useMemo<Store[]>(() => {
    return stores.filter(store => availableForRoute(store, year, currentYear))
  }, [stores, year, currentYear])

  useEffect(() => {
    const available = new Set(storesAvailableForPlanning.map(store => store.id))
    setRouteSelectedStores(previous => {
      const next = new Set([...previous].filter(id => available.has(id)))
      return next.size === previous.size ? previous : next
    })
  }, [storesAvailableForPlanning])

  // Stores with valid coordinates are used for map display and route optimization.
  const storesWithLocations = useMemo<StoreWithCoords[]>(() => {
    return storesAvailableForPlanning
      .filter((s): s is StoreWithCoords => (
        s.latitude !== null &&
        s.longitude !== null &&
        Number.isFinite(Number(s.latitude)) &&
        Number.isFinite(Number(s.longitude))
      ))
      .map((s) => ({
        ...s,
        latitude: Number(s.latitude),
        longitude: Number(s.longitude),
      }))
  }, [storesAvailableForPlanning])

  // Get stores in the selected area (or all areas) for route building table.
  const storesInRouteArea = useMemo(() => {
    const candidateStores = routeArea
      ? storesAvailableForPlanning.filter((s) => getRouteStoreArea(s) === routeArea)
      : storesAvailableForPlanning

    return [...candidateStores].sort((a, b) => {
      const areaA = getRouteStoreArea(a)
      const areaB = getRouteStoreArea(b)
      if (areaA !== areaB) return areaA.localeCompare(areaB)
      return a.store_name.localeCompare(b.store_name)
    })
  }, [routeArea, storesAvailableForPlanning])

  const storesInRouteAreaWithLocations = useMemo(() => {
    const candidateStores = routeArea
      ? storesWithLocations.filter((s) => getRouteStoreArea(s) === routeArea)
      : storesWithLocations

    return [...candidateStores].sort((a, b) => {
      const areaA = getRouteStoreArea(a)
      const areaB = getRouteStoreArea(b)
      if (areaA !== areaB) return areaA.localeCompare(areaB)
      return a.store_name.localeCompare(b.store_name)
    })
  }, [routeArea, storesWithLocations])

  const routeSelectedStoreList = useMemo(() => {
    const byId = new Map(storesInRouteArea.map((store) => [store.id, store]))
    return Array.from(routeSelectedStores)
      .map((storeId) => byId.get(storeId))
      .filter((store): store is Store => Boolean(store))
  }, [routeSelectedStores, storesInRouteArea])

  // Get stores with planned dates, grouped by manager + planned date.
  const plannedRoutes = useMemo(() => {
    return groupPlannedRoutes(stores, year).map(route => {
      const group = { ...route, assignedManager: route.stores[0].assigned_manager ?? null }
      const key = route._groupKey
      // If we have a custom order for this route, apply it
      if (routeStoreOrder[key] && routeStoreOrder[key].length === group.stores.length) {
        const orderedStores = routeStoreOrder[key]
          .map(storeId => group.stores.find(s => s.id === storeId))
          .filter(Boolean) as Store[]
        // Add any stores not in the order (shouldn't happen, but safety check)
        const orderedIds = new Set(orderedStores.map(s => s.id))
        const remainingStores = group.stores.filter(s => !orderedIds.has(s.id))
        return {
          ...group,
          stores: [...orderedStores, ...remainingStores]
        }
      }
      // Otherwise, sort by route_sequence from database
      const sortedStores = [...group.stores].sort((a, b) => {
        if (a.route_sequence !== null && b.route_sequence !== null) {
          return a.route_sequence - b.route_sequence
        }
        if (a.route_sequence !== null) return -1
        if (b.route_sequence !== null) return 1
        return 0
      })
      return {
        ...group,
        stores: sortedStores
      }
    }).sort((a, b) => {
      const dateA = a.plannedDate || ''
      const dateB = b.plannedDate || ''
      return dateA.localeCompare(dateB)
    })
  }, [stores, routeStoreOrder, year])

  // Search the whole route so finding a store never hides other stops from
  // someone about to change the date or remove a booking.
  const search = bookingQuery.trim().toLowerCase()
  const matchingRoutes = useMemo(() => {
    if (!search) return plannedRoutes
    const words = search.split(/\s+/)
    return plannedRoutes.filter(group => {
      const fields = [
        group.assignedManager?.full_name, getRouteAreaLabel(group.stores), group.plannedDate,
        formatPlannedRouteDate(group.plannedDate), formatPlannedRouteDate(group.plannedDate, 'd MMMM yyyy'),
        ...group.stores.flatMap(store => [
          store.store_name, store.store_code, store.postcode, store.postcode?.replace(/\s/g, ''),
        ]),
      ].join(' ').toLowerCase()
      return words.every(word => fields.includes(word))
    })
  }, [plannedRoutes, search])

  const overdueRoutes = useMemo(
    () => plannedRoutes.filter((group) => isPlannedRoutePast(group.plannedDate)),
    [plannedRoutes]
  )

  const activeOverdueRoute = useMemo(() => {
    if (isOverdueReviewPaused) return null

    if (overdueRouteKey) {
      return (
        overdueRoutes.find((group) => {
          const groupKey = group._groupKey
          return groupKey === overdueRouteKey
        }) || null
      )
    }

    return (
      overdueRoutes.find((group) => {
        const groupKey = group._groupKey
        return !dismissedOverdueRouteKeys.has(groupKey)
      }) || null
    )
  }, [dismissedOverdueRouteKeys, isOverdueReviewPaused, overdueRouteKey, overdueRoutes])

  const activeOverdueRouteKey = activeOverdueRoute
    ? activeOverdueRoute._groupKey
    : null

  useEffect(() => {
    if (overdueRouteKey && !overdueRoutes.some((group) => {
      const groupKey = group._groupKey
      return groupKey === overdueRouteKey
    })) {
      setOverdueRouteKey(null)
    }
  }, [overdueRouteKey, overdueRoutes])

  useEffect(() => {
    if (!activeOverdueRouteKey) {
      setOverdueRouteNewDate('')
      return
    }

    setOverdueRouteNewDate(getTodayDateInputValue())
  }, [activeOverdueRouteKey])

  const handleDeleteRouteGroup = (group: (typeof plannedRoutes)[number]) => {
    setRouteToDelete({
      key: group._groupKey,
      ids: group.stores.map(store => store.id),
      name: group.stores.map(store => store.store_name).join(', '),
    })
    setDeleteConfirmOpen(true)
  }

  const handleRemoveStoreFromRoute = async (storeId: string) => {
    setLoading({ ...loading, [storeId]: true })
    try {
      const result = await updateRoutePlannedDate(storeId, null)
      if (result.error) throw new Error(result.error)
    } catch (error) {
      console.error('Error removing store from route:', error)
      router.refresh()
      alert('Couldn’t confirm the change. Check the route before removing this store again.')
    } finally {
      setLoading({ ...loading, [storeId]: false })
    }
  }

  // Only keep a temporary order while a change is saving. The refreshed
  // groups above already sort by the stored sequence.
  useEffect(() => { setRouteStoreOrder({}) }, [stores])

  const handleReorderStore = async (groupKey: string, storeId: string, direction: 'up' | 'down') => {
    const group = plannedRoutes.find((g) => {
      const key = g._groupKey
      return key === groupKey
    })
    
    if (!group) return

    const currentOrder = routeStoreOrder[groupKey] || group.stores.map(s => s.id)
    const currentIndex = currentOrder.indexOf(storeId)
    
    if (currentIndex === -1) return
    
    if (direction === 'up' && currentIndex === 0) return
    if (direction === 'down' && currentIndex === currentOrder.length - 1) return

    const newOrder = [...currentOrder]
    const swapIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1
    ;[newOrder[currentIndex], newOrder[swapIndex]] = [newOrder[swapIndex], newOrder[currentIndex]]

    // Update state immediately for responsive UI
    setRouteStoreOrder({
      ...routeStoreOrder,
      [groupKey]: newOrder
    })

    // Save to database
    try {
      const { updateRouteSequence } = await import('@/app/actions/route-planning')
      const result = await updateRouteSequence(newOrder, groupKey)
      if (result.error) throw new Error(result.error)
    } catch (error) {
      console.error('Error saving route order:', error)
      // Revert on error
      setRouteStoreOrder({
        ...routeStoreOrder,
        [groupKey]: currentOrder
      })
      router.refresh()
      alert('Couldn’t save the full route order. Check the stops before trying again.')
      return
    }

    // Update the selected route directions if it's currently open for this group
    if (selectedRouteForDirections) {
      const reorderedStores = newOrder
        .map(id => group.stores.find(s => s.id === id))
        .filter(Boolean) as Store[]
      setSelectedRouteForDirections({
        ...selectedRouteForDirections,
        stores: reorderedStores
      })
    }
  }

  const confirmDeleteRoute = async () => {
    if (!routeToDelete) return
    setDeleteConfirmOpen(false)
    setRouteToDelete(null)
    const group = plannedRoutes.find(route => route._groupKey === routeToDelete.key)
    if (!group || group.stores.length !== routeToDelete.ids.length ||
      !group.stores.every(store => routeToDelete.ids.includes(store.id))) {
      alert('This route has changed. Check the stops before deleting it.')
      return
    }

    const markBusy = (busy: boolean) => setLoading(current => ({
      ...current, ...Object.fromEntries(routeToDelete.ids.map(id => [id, busy])),
    }))
    markBusy(true)
    try {
      const changes = await Promise.all(routeToDelete.ids.map(id => updateRoutePlannedDate(id, null)))
      if (changes.some(result => result.error)) {
        alert('Some stops could not be removed. The saved times and breaks have been kept. Check Planned Routes.')
        return
      }
      if (group.managerId) {
        const cleanup = await Promise.all([
          deleteAllRouteVisitTimes(group.managerId, group.plannedDate, group.region),
          deleteAllRouteOperationalItems(group.managerId, group.plannedDate, group.region),
        ])
        if (cleanup.some(result => result.error)) {
          alert('The visits were removed. Some extra stops or times could not be cleared.')
        }
      }
    } catch {
      alert('Couldn’t confirm the change. Check Planned Routes before trying again.')
    } finally {
      markBusy(false)
      router.refresh()
    }
  }

  const handleRouteAreaSelect = (area: string | null) => {
    setRouteArea(area)
    setRouteSelectedStores(new Set()) // Clear selections when area changes
    setOptimizationSummary(null)
    setRouteValidationHint(null)
  }

  const handleRouteStoreToggle = (storeId: string) => {
    if (isCreatingRoute) return
    const newSelected = new Set(routeSelectedStores)
    if (newSelected.has(storeId)) {
      newSelected.delete(storeId)
    } else {
      if (newSelected.size >= routeStopLimit) {
        setRouteValidationHint(`Maximum ${routeStopLimit} stores per route. Deselect a store before adding another.`)
        return
      }
      newSelected.add(storeId)
    }
    setRouteSelectedStores(newSelected)
    setOptimizationSummary(null)
    setRouteValidationHint(null)
  }

  const handleOptimizeRoute = async () => {
    const targetStopCount = Math.min(routeStopLimit, storesInRouteAreaWithLocations.length)

    if (!routeManager) {
      setRouteValidationHint('Select a manager before requesting an optimal route.')
      return
    }

    if (storesInRouteAreaWithLocations.length < 2) {
      setRouteValidationHint('At least 2 stores with map coordinates are required for optimization.')
      return
    }

    setIsOptimizing(true)
    try {
      const manager = profiles.find(p => p.id === routeManager)
      if (!manager) {
        setRouteValidationHint('Selected manager was not found. Choose a different manager.')
        setIsOptimizing(false)
        return
      }

      // Get manager home location (optional - optimization can work without it)
      const managerHome = manager.home_latitude && manager.home_longitude
        ? {
            latitude: typeof manager.home_latitude === 'string' 
              ? parseFloat(manager.home_latitude) 
              : manager.home_latitude,
            longitude: typeof manager.home_longitude === 'string' 
              ? parseFloat(manager.home_longitude) 
              : manager.home_longitude,
            address: manager.home_address || 'Manager Home',
          }
        : null
      
      // If no home address, show a warning but continue
      if (!managerHome) {
        console.warn('Manager home address not set - optimization will use store-to-store distances only')
      }

      const response = await fetch('/api/ai/route-optimization', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          stores: storesInRouteAreaWithLocations,
          managerHome,
          constraints: {
            stopLimit: targetStopCount,
            maxDriveMinutes: maxDriveMinutes ? Number(maxDriveMinutes) : null,
            maxRouteHours: maxRouteHours ? Number(maxRouteHours) : null,
            prioritize: optimizerPriority,
            requireHomeStart,
            requireHomeEnd,
          },
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
        console.error('Route optimization API error:', errorData)
        throw new Error(errorData.error || 'Failed to optimize route')
      }

      const result = await response.json()
      
      if (result.storeIds && Array.isArray(result.storeIds)) {
        const validStoreIds = result.storeIds.filter((id: string) => {
          const idStr = String(id).trim()
          const found = storesInRouteAreaWithLocations.some(store => {
            const storeIdStr = String(store.id).trim()
            return storeIdStr === idStr
          })
          return found
        })
        
        if (validStoreIds.length > 0) {
          const limitedStoreIds = validStoreIds.slice(0, targetStopCount)
          const newSelectedSet = new Set<string>(limitedStoreIds)
          setRouteSelectedStores(newSelectedSet)
          
          if (result.estimate) {
            const summaryParts = [
              `${result.estimate.stopCount} stops`,
              `${result.estimate.totalDistanceMiles} mi`,
              `${result.estimate.totalDriveMinutes} mins drive`,
              `${Math.round(result.estimate.totalRouteMinutes / 60)}h total`,
            ]
            setOptimizationSummary(summaryParts.join(' • '))
          } else {
            setOptimizationSummary(`${newSelectedSet.size} optimized stop${newSelectedSet.size !== 1 ? 's' : ''} selected`)
          }

          if (Array.isArray(result.warnings) && result.warnings.length > 0) {
            alert(result.warnings.join('\\n'))
          }

          requestAnimationFrame(() => {
            setTimeout(() => {
              const firstSelected = document.querySelector(`[data-store-id="${limitedStoreIds[0]}"]`)
              if (firstSelected) {
                firstSelected.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
              }
            }, 100)
          })
        } else {
          alert('The optimized stores were not found in the available store list. Please try again.')
        }
      } else if (result.error) {
        alert(`Unable to optimize route: ${result.error}. Please select stores manually.`)
      } else {
        alert('Unable to get optimal route. Please select stores manually.')
      }
    } catch (error) {
      console.error('Error optimizing route:', error)
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      alert(`Error optimizing route: ${errorMessage}. Please try again or select stores manually.`)
    } finally {
      setIsOptimizing(false)
    }
  }

  const handleCreateRoute = async () => {
    const routeCreationBlocker = getRouteCreationBlocker({
      routeManager,
      routeDate: checkedDate,
      selectedStopCount: routeSelectedStores.size,
      stopLimit: routeStopLimit,
      isCreatingRoute,
    })
    if (routeCreationBlocker || !routeManager) {
      setRouteValidationHint(routeCreationBlocker || 'Select a manager to create the route.')
      return
    }

    setIsCreatingRoute(true)
    try {
      const result = await bookRoute([...routeSelectedStores], routeManager, checkedDate)
      if (result.error) {
        setRouteValidationHint(result.error)
        router.refresh()
      } else {
        setRouteSelectedStores(new Set())
        setBookingQuery('')
        setRouteManager('')
        setRouteDate('')
        setOptimizationSummary(null)
        setRouteValidationHint(null)
      }
    } catch {
      setRouteValidationHint('Couldn’t confirm the booking. Check Planned Routes before trying again.')
      router.refresh()
    } finally {
      setIsCreatingRoute(false)
    }
  }

  const openRouteDirectionsForGroup = (
    group: {
      stores: Store[]
      assignedManager: { full_name: string | null } | null
      plannedDate: string
      managerId: string | null
      region: string | null
    },
    groupKey: string
  ) => {
    const routeManagerProfile = profiles.find((profile) => profile.id === group.managerId)
    const routeManagerHome = routeManagerProfile && routeManagerProfile.home_latitude && routeManagerProfile.home_longitude
      ? {
          latitude: typeof routeManagerProfile.home_latitude === 'string'
            ? parseFloat(routeManagerProfile.home_latitude)
            : routeManagerProfile.home_latitude,
          longitude: typeof routeManagerProfile.home_longitude === 'string'
            ? parseFloat(routeManagerProfile.home_longitude)
            : routeManagerProfile.home_longitude,
          address: routeManagerProfile.home_address || 'Manager Home',
        }
      : null

    const orderedStores = routeStoreOrder[groupKey]
      ? routeStoreOrder[groupKey]
          .map((id) => group.stores.find((store) => store.id === id))
          .filter(Boolean) as Store[]
      : group.stores

    setSelectedRouteForDirections({
      stores: orderedStores,
      managerHome: routeManagerHome,
      managerName: group.assignedManager?.full_name || 'Unassigned',
      plannedDate: group.plannedDate,
      managerUserId: group.managerId,
      region: group.region,
    })
  }

  const availableStoreCount = storesAvailableForPlanning.length
  const plannedRouteCount = plannedRoutes.length

  const updateRouteDateForGroup = async (
    group: (typeof plannedRoutes)[number],
    newDate: string
  ) => {
    if (!newDate || newDate === group.plannedDate) return
    if (newDate < today || newDate > `${currentYear + 1}-12-31`) {
      setEditingRouteGroup(null)
      alert(`Choose a date from today to 31 December ${currentYear + 1}.`)
      return
    }

    setLoading((current) => ({ ...current, [group.stores[0].id]: true }))
    try {
      const { updateComplianceAudit2Tracking } = await import('@/app/actions/stores')
      await Promise.all(
        group.stores.map(async (store) => {
          const result = await updateComplianceAudit2Tracking(store.id, group.managerId, newDate)
          if (result.error) throw new Error(result.error)
        })
      )
      router.refresh()
    } catch (error) {
      console.error('Error updating route date:', error)
      setEditingRouteGroup(null)
      router.refresh()
      alert('Couldn’t confirm the date for every store. Check Planned Routes before trying again.')
    } finally {
      setLoading((current) => ({ ...current, [group.stores[0].id]: false }))
    }
  }

  const openOverdueRouteReview = (groupKey: string) => {
    setOverdueRouteKey(groupKey)
    setOverdueRouteNewDate(getTodayDateInputValue())
    setIsOverdueReviewPaused(false)
  }

  const closeOverdueRouteReview = () => {
    if (isResolvingOverdueRoute) return

    setOverdueRouteKey(null)
    setOverdueRouteNewDate('')
    setIsOverdueReviewPaused(true)
  }

  const clearResolvedOverdueRoute = (groupKey: string) => {
    setDismissedOverdueRouteKeys((current) => {
      const next = new Set(current)
      next.add(groupKey)
      return next
    })
    setOverdueRouteKey(null)
    setOverdueRouteNewDate('')
    setIsOverdueReviewPaused(false)
  }

  const handleCompleteOverdueRoute = async () => {
    if (!activeOverdueRoute || !activeOverdueRouteKey) return

    setIsResolvingOverdueRoute(true)
    const storeIds = activeOverdueRoute.stores.map((store) => store.id)

    try {
      const result = await completeRoute(storeIds)

      if (result.error) {
        alert(`Error completing route: ${result.error}`)
        return
      }

      if (activeOverdueRoute.managerId && activeOverdueRoute.plannedDate) {
        const cleanupResults = await Promise.all([
          deleteAllRouteVisitTimes(activeOverdueRoute.managerId, activeOverdueRoute.plannedDate, activeOverdueRoute.region),
          deleteAllRouteOperationalItems(activeOverdueRoute.managerId, activeOverdueRoute.plannedDate, activeOverdueRoute.region),
        ])
        const cleanupError = cleanupResults.find((cleanupResult) => cleanupResult.error)?.error
        if (cleanupError) {
          console.error('Error clearing completed route detail rows:', cleanupError)
        }
      }

      const completedStoreIds = new Set(storeIds)
      setStores((currentStores) =>
        currentStores.map((store) =>
          completedStoreIds.has(store.id)
            ? {
                ...store,
                compliance_audit_2_planned_date: null,
                route_sequence: null,
              }
            : store
        )
      )
      clearResolvedOverdueRoute(activeOverdueRouteKey)
      router.refresh()
    } catch (error) {
      console.error('Error completing overdue route:', error)
      alert('Error completing route. Please try again.')
    } finally {
      setIsResolvingOverdueRoute(false)
    }
  }

  const handleRescheduleOverdueRoute = async () => {
    if (!activeOverdueRoute || !activeOverdueRouteKey || !overdueRouteNewDate) return

    if (isPlannedRoutePast(overdueRouteNewDate)) {
      alert('Choose today or a future date for the route.')
      return
    }

    setIsResolvingOverdueRoute(true)
    const storeIds = activeOverdueRoute.stores.map((store) => store.id)

    try {
      const result = await rescheduleRoute(storeIds, overdueRouteNewDate)

      if (result.error) {
        alert(`Error rescheduling route: ${result.error}`)
        return
      }

      const rescheduledStoreIds = new Set(storeIds)
      setStores((currentStores) =>
        currentStores.map((store) =>
          rescheduledStoreIds.has(store.id)
            ? {
                ...store,
                compliance_audit_2_planned_date: overdueRouteNewDate,
              }
            : store
        )
      )
      clearResolvedOverdueRoute(activeOverdueRouteKey)
      router.refresh()
    } catch (error) {
      console.error('Error rescheduling overdue route:', error)
      alert('Error rescheduling route. Please try again.')
    } finally {
      setIsResolvingOverdueRoute(false)
    }
  }

  const plannedStoreCount = plannedRoutes.reduce((total, route) => total + route.stores.length, 0)
  const managerCount = profiles.length
  const storesInRouteAreaMissingCoordsCount = storesInRouteArea.length - storesInRouteAreaWithLocations.length
  const canOptimizeRoute = Boolean(routeManager) && storesInRouteAreaWithLocations.length >= 2 && !isOptimizing
  const routeCreationBlocker = getRouteCreationBlocker({
    routeManager,
    routeDate: checkedDate,
    selectedStopCount: routeSelectedStores.size,
    stopLimit: routeStopLimit,
    isCreatingRoute,
  })
  const canCreateRoute = isRouteCreationReady({
    routeManager,
    routeDate: checkedDate,
    selectedStopCount: routeSelectedStores.size,
    stopLimit: routeStopLimit,
    isCreatingRoute,
  })

  return (
    <div className="space-y-3 md:px-6 md:py-5 lg:px-8 sm:space-y-6">
      <div className="workspace-intro rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5 md:p-6">
        <div>
          <div className="mb-3 flex flex-col items-start justify-between gap-3 sm:mb-5 md:flex-row md:items-center">
            <div>
              <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-lime-700 md:text-xs">
                <Navigation size={14} /> {year} · First and second visits
              </div>
              <h1 className="workspace-title mb-1 text-xl font-bold tracking-tight text-slate-950 sm:text-3xl">Route Planning</h1>
              <p className="hidden max-w-2xl text-sm leading-6 text-slate-500 sm:block">
                Choose a date and stores, or find a visit already booked by any manager.
              </p>
            </div>

            <div className="flex w-full shrink-0 flex-col gap-2 sm:flex-row md:w-auto md:flex-col xl:flex-row">
              <nav aria-label="Planning year" className="flex min-w-0 flex-1 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 md:w-auto">
                {[currentYear, currentYear+1].map(option => (
                  <Link key={option} href={`/route-planning?year=${option}`} scroll={false}
                    aria-current={year === option ? 'page' : undefined}
                    className={cn('inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-6 font-bold', year === option ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-white')}>
                    {option}
                  </Link>
                ))}
              </nav>
              {plannedRouteCount > 0 && (
                <Button
                  type="button"
                  className="min-h-11 shrink-0 bg-[#202922] text-white hover:bg-[#324539]"
                  onClick={() => {
                    bookingSearch.current?.focus({ preventScroll: true })
                    bookingSearch.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
                  }}
                >
                  <Search className="mr-2 h-4 w-4" />Find a booking
                </Button>
              )}
            </div>
          </div>

          <WorkspaceMetrics label="Route overview" items={[
            { label: 'Available stores', value: availableStoreCount, detail: `Ready to book in ${year}` },
            { label: 'Planned routes', value: plannedRouteCount, detail: 'One per manager per day' },
            { label: 'Planned stores', value: plannedStoreCount },
            { label: 'Managers', value: managerCount },
          ]} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:gap-6 xl:grid-cols-12 xl:gap-6">
        <div className="min-w-0 space-y-3 sm:space-y-6 xl:col-span-7">
          <Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
            <CardHeader className="border-b border-slate-100 p-3 sm:p-4 md:p-6">
          <CardTitle className="text-lg flex items-center gap-2 text-slate-800">
            <Plus className="h-5 w-5" />
            Plan a visit in {year}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-3 sm:space-y-4 sm:p-4 md:space-y-6 md:p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(155px,1fr))] md:gap-4">
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <Home className="h-4 w-4" />
                Manager
              </label>
              <Select
                value={routeManager}
                onValueChange={(value) => {
                  setRouteManager(value)
                  setRouteValidationHint(null)
                }}
              >
                <SelectTrigger aria-label="Manager" className="min-h-11 rounded-xl border-slate-200 bg-slate-50 font-medium text-slate-700">
                  <SelectValue placeholder="Select manager..." />
                </SelectTrigger>
                <SelectContent className="z-[9999]">
                  {profiles
                    .filter((profile) => profile.full_name?.trim().toLowerCase() !== 'capener182')
                    .map((profile) => (
                      <SelectItem key={profile.id} value={profile.id}>
                        {getRouteManagerDisplayName(profile.full_name)}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              {!routeManager && routeValidationHint ? (
                <p className="text-xs font-medium text-rose-600">{routeValidationHint}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <Calendar className="h-4 w-4" />
                Route Date
              </label>
              <Input
                type="date"
                aria-label="Route date"
                value={routeDate}
                onChange={e => { setRouteDate(e.target.value); setRouteValidationHint(null) }}
                min={firstDate}
                max={`${year}-12-31`}
                className="min-h-11 w-full min-w-0 rounded-xl border-slate-200 bg-slate-50 font-bold text-blue-700"
              />
              {routeDate && !checkedDate && <p role="alert" className="text-sm text-red-700">Choose a date in {year} that hasn’t passed.</p>}
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <Filter className="h-4 w-4" />
                Area
              </label>
              <Select value={routeArea || 'all'} onValueChange={(value) => handleRouteAreaSelect(value === 'all' ? null : value)}>
                <SelectTrigger aria-label="Area" className="min-h-11 rounded-xl border-slate-200 bg-slate-50 font-medium text-slate-700">
                  <SelectValue placeholder="Select area..." />
                </SelectTrigger>
                <SelectContent className="z-[9999]">
                  <SelectItem value="all">All Areas</SelectItem>
                  {uniqueAreas.map((area) => (
                    <SelectItem key={area} value={area}>
                      {getReportingAreaDisplayName(area)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <details className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/80">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Settings2 className="h-4 w-4 text-blue-500" />
                Route options
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                {optimizationSummary ? 'Configured' : 'Optional'}
              </span>
            </summary>

            <div className="space-y-2.5 border-t border-slate-200 bg-white px-3 py-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Stop limit</label>
                  <Input
                    type="number"
                    min={1}
                    max={6}
                    value={routeStopLimit}
                    onChange={(e) => {
                      const next = Number(e.target.value) || 1
                      setRouteStopLimit(Math.max(1, Math.min(6, next)))
                      setOptimizationSummary(null)
                    }}
                    className="rounded-[16px] border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Priority</label>
                  <Select
                    value={optimizerPriority}
                    onValueChange={(value) => {
                      setOptimizerPriority(value as 'balanced' | 'min_drive' | 'tight_cluster')
                      setOptimizationSummary(null)
                    }}
                  >
                    <SelectTrigger className="rounded-[16px] border-slate-200 bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[9999]">
                      <SelectItem value="balanced">Balanced</SelectItem>
                      <SelectItem value="min_drive">Min Drive Time</SelectItem>
                      <SelectItem value="tight_cluster">Tight Clusters</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Max drive mins</label>
                  <Input
                    type="number"
                    min={0}
                    placeholder="Optional"
                    value={maxDriveMinutes}
                    onChange={(e) => {
                      setMaxDriveMinutes(e.target.value)
                      setOptimizationSummary(null)
                    }}
                    className="rounded-[16px] border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Max route hours</label>
                  <Input
                    type="number"
                    min={0}
                    step={0.5}
                    placeholder="Optional"
                    value={maxRouteHours}
                    onChange={(e) => {
                      setMaxRouteHours(e.target.value)
                      setOptimizationSummary(null)
                    }}
                    className="rounded-[16px] border-slate-200 bg-white"
                  />
                </div>
              </div>

              <label className="flex min-h-[48px] items-center gap-3 rounded-[16px] border border-slate-200 bg-slate-50 px-4 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  checked={requireHomeStart}
                  onChange={(e) => {
                    setRequireHomeStart(e.target.checked)
                    setOptimizationSummary(null)
                  }}
                />
                Start from manager home
              </label>

              <label className="flex min-h-[48px] items-center gap-3 rounded-[16px] border border-slate-200 bg-slate-50 px-4 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  checked={requireHomeEnd}
                  onChange={(e) => {
                    setRequireHomeEnd(e.target.checked)
                    setOptimizationSummary(null)
                  }}
                />
                Return to manager home
              </label>

              {optimizationSummary ? (
                <p className="text-xs font-medium text-blue-700">{optimizationSummary}</p>
              ) : null}
            </div>
          </details>

          {!storesInRouteArea.length && (
            <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              No stores are available here for {year}.{routeArea && ' Try All Areas.'}
            </p>
          )}
          {storesInRouteArea.length > 0 && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:space-y-4 sm:p-4">
              <div className="space-y-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Available stores · {getReportingAreaDisplayName(routeArea, 'All Areas')} ({storesInRouteArea.length})
                  </h3>
                  {storesInRouteAreaMissingCoordsCount > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-500">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {storesInRouteAreaMissingCoordsCount} store{storesInRouteAreaMissingCoordsCount === 1 ? '' : 's'} missing map coordinates
                    </p>
                  )}
                </div>
                <div className="flex w-full flex-wrap items-center gap-2">
                  {storesInRouteAreaWithLocations.length >= 2 && (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={handleOptimizeRoute}
                      disabled={!canOptimizeRoute}
                      className="min-h-11 flex-1 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                      title={routeManager ? `Suggest an optimal ${Math.min(routeStopLimit, storesInRouteAreaWithLocations.length)}-stop route` : 'Select a manager first'}
                    >
                      {isOptimizing ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Optimizing...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4 mr-2" />
                          Suggest {Math.min(routeStopLimit, storesInRouteAreaWithLocations.length)} stops
                        </>
                      )}
                    </Button>
                  )}
                  {!routeManager && storesInRouteAreaWithLocations.length >= 2 ? (
                    <p className="text-xs font-medium text-rose-600 sm:max-w-[220px]">
                      Choose a manager for route suggestions.
                    </p>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (
                        routeSelectedStores.size >= routeStopLimit ||
                        routeSelectedStores.size === Math.min(routeStopLimit, storesInRouteArea.length)
                      ) {
                        setRouteSelectedStores(new Set())
                      } else {
                        const maxStores = Math.min(routeStopLimit, storesInRouteArea.length)
                        setRouteSelectedStores(new Set(storesInRouteArea.slice(0, maxStores).map(s => s.id)))
                      }
                      setOptimizationSummary(null)
                      setRouteValidationHint(null)
                    }}
                    className="min-h-11 flex-1 rounded-lg border-slate-200 bg-white hover:bg-slate-50"
                  >
                    {routeSelectedStores.size >= routeStopLimit || (routeSelectedStores.size > 0 && routeSelectedStores.size === Math.min(routeStopLimit, storesInRouteArea.length))
                      ? 'Deselect All'
                      : `Select first ${Math.min(routeStopLimit, storesInRouteArea.length)}`}
                  </Button>
                </div>
              </div>
              <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {storesInRouteArea.map((store) => {
                      const isSelected = routeSelectedStores.has(store.id)
                      const isDisabled = !isSelected && routeSelectedStores.size >= routeStopLimit
                      const hasCoords =
                        store.latitude !== null &&
                        store.longitude !== null &&
                        Number.isFinite(Number(store.latitude)) &&
                        Number.isFinite(Number(store.longitude))
                      return (
                        <button
                          key={store.id}
                          type="button"
                          aria-pressed={isSelected}
                          disabled={isDisabled || isCreatingRoute}
                          data-store-id={store.id}
                          onClick={() => {
                            if (isDisabled) return
                            handleRouteStoreToggle(store.id)
                          }}
                          className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition-all sm:gap-3 sm:p-3 ${
                            isDisabled
                              ? 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-50'
                              : isSelected
                              ? 'cursor-pointer border-blue-200 bg-blue-50 shadow-sm'
                              : 'cursor-pointer border-slate-100 bg-white hover:border-blue-100 hover:bg-slate-50'
                          }`}
                        >
                      <span className={`flex-shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center ${
                        isSelected ? 'bg-blue-500 border-blue-500' : 'border-slate-300'
                      }`}>
                        {isSelected && <CheckCircle2 className="h-4 w-4 text-white" />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="font-bold text-slate-900 flex items-center flex-wrap gap-2">
                          {store.store_name}
                          {revisitInYear(store, year) && (
                            <span className="rounded border border-red-100 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-600">
                              Revisit
                            </span>
                          )}
                        </span>
                        {(getDisplayStoreCode(store.store_code) || store.reporting_area) && (
                          <span className="mt-0.5 block text-xs font-medium text-slate-500">
                            {getDisplayStoreCode(store.store_code) || ''}
                            {store.reporting_area ? `${getDisplayStoreCode(store.store_code) ? ' • ' : ''}${getReportingAreaDisplayName(store.reporting_area)}` : ''}
                          </span>
                        )}
                        {!hasCoords && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            <MapPin className="h-3 w-3" />
                            No map location
                          </span>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="sticky bottom-3 z-20 mt-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg shadow-slate-200/70 backdrop-blur sm:rounded-2xl">
                <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm font-semibold text-slate-800">
                    {routeSelectedStores.size > 0
                      ? `${routeSelectedStores.size} of ${routeStopLimit} stops selected`
                      : 'No stores selected'}
                  </span>
                  <span className={cn('text-xs font-medium', canCreateRoute ? 'text-emerald-700' : 'text-slate-500')}>
                    {canCreateRoute ? 'Ready to create route' : routeCreationBlocker}
                  </span>
                </div>
                {routeSelectedStoreList.length > 0 ? (
                  <ol className="mb-3 flex flex-wrap gap-1.5">
                    {routeSelectedStoreList.map((store, index) => (
                      <li key={store.id} className="rounded-full border border-blue-100 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800">
                        {index + 1}. {store.store_name}
                      </li>
                    ))}
                  </ol>
                ) : null}
                {routeValidationHint && routeManager ? (
                  <p role="alert" className="mb-2 text-sm font-medium text-rose-700">{routeValidationHint}</p>
                ) : null}
                    <Button
                      onClick={handleCreateRoute}
                      disabled={!canCreateRoute}
                      className="min-h-11 w-full rounded-xl bg-emerald-700 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                    >
                      {isCreatingRoute ? 'Saving route…' : routeSelectedStores.size ? `Create route with ${routeSelectedStores.size} ${routeSelectedStores.size === 1 ? 'store' : 'stores'}` : 'Create route'}
                    </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>

      <div className="min-w-0 space-y-3 sm:space-y-6 xl:col-span-5">
      {/* Map */}
      <details
        className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl md:hidden"
        open={Boolean(routeArea || routeSelectedStores.size > 0)}
      >
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-3 text-left sm:px-4 sm:py-4">
          <MapPin className="h-5 w-5 text-emerald-500" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">Store Locations Map</p>
            <p className="text-xs text-slate-500">
              {routeArea
                ? storesWithLocations.filter((store) => getRouteStoreArea(store) === routeArea).length
                : storesWithLocations.length}{' '}
              stores with locations
            </p>
          </div>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-200 p-3 pt-3 sm:p-4 sm:pt-4">
          <div
            className="relative h-[320px] w-full overflow-hidden rounded-[20px] border border-slate-200"
            style={{ zIndex: 0 }}
          >
            <MapComponent
              stores={storesWithLocations}
              managerHome={managerHome}
              selectedStores={routeSelectedStores}
              onStoreSelect={handleRouteStoreToggle}
              filteredArea={routeArea}
            />
          </div>
        </div>
      </details>
      <Card className="hidden h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:flex">
        <CardHeader className="border-b border-slate-200 bg-white p-6">
          <CardTitle className="text-lg flex items-center gap-2 text-slate-800">
            <MapPin className="h-5 w-5 text-emerald-500" />
            Store Locations Map
            <span className="ml-auto rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              ({routeArea
                ? storesWithLocations.filter((store) => getRouteStoreArea(store) === routeArea).length
                : storesWithLocations.length}{' '}
              stores with locations)
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 p-6 pt-0">
          <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-200" style={{ zIndex: 0 }}>
            <MapComponent
              stores={storesWithLocations}
              managerHome={managerHome}
              selectedStores={routeSelectedStores}
              onStoreSelect={handleRouteStoreToggle}
              filteredArea={routeArea}
            />
          </div>
        </CardContent>
      </Card>

      {/* Planned Routes Table */}
      <Card className="overflow-hidden rounded-xl border-slate-200 bg-white shadow-sm sm:rounded-2xl">
        <CardHeader className="border-b border-slate-200 bg-white p-3 sm:p-4 md:p-6">
          <CardTitle className="text-lg flex items-center gap-2 text-slate-800">
            <Calendar className="h-5 w-5 text-blue-500" />
            Planned Routes
            <span role="status" className="ml-auto shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              {search ? `${matchingRoutes.length} of ` : ''}{plannedRouteCount} {plannedRouteCount === 1 ? 'route' : 'routes'}
            </span>
          </CardTitle>
          {plannedRouteCount > 0 && (
            <div className="relative mt-3">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
              <Input
                ref={bookingSearch}
                aria-label="Search planned routes"
                placeholder="Store, code, manager or date"
                autoComplete="off"
                value={bookingQuery}
                onChange={event => setBookingQuery(event.target.value)}
                className="min-h-11 w-full scroll-mt-[calc(var(--mobile-header-height,5rem)+4rem)] bg-white pl-9 pr-11 text-base sm:text-sm md:scroll-mt-16"
              />
              {bookingQuery && (
                <button
                  type="button"
                  aria-label="Clear booking search"
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-slate-700"
                  onClick={() => { setBookingQuery(''); bookingSearch.current?.focus() }}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </CardHeader>
        <CardContent className="p-3 sm:p-4 md:p-6">
          {extras === null && (
            <p role="status" className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
              Your store visits are shown. Reload to see breaks and other stops.
            </p>
          )}
          {plannedRoutes.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-slate-100 bg-slate-50/50 py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Car className="h-6 w-6" />
              </div>
              <p className="mb-1 text-sm font-bold text-slate-600">No routes planned yet.</p>
              <p className="mx-auto max-w-[220px] text-xs text-slate-400">
                Choose a manager, a date and the stores to visit.
              </p>
            </div>
          ) : !matchingRoutes.length ? (
            <p className="py-6 text-center text-sm text-slate-700">No matching bookings in {year}. Try a different name or date.</p>
          ) : (
            <>
              <div className="space-y-2.5 min-[1850px]:hidden">
                {matchingRoutes.map((group) => {
                  const groupKey = group._groupKey
                  const isEditing = editingRouteGroup === groupKey
                  const isRouteOverdue = isPlannedRoutePast(group.plannedDate)

                  return (
                    <div
                      key={groupKey}
                      className={cn(
                        'rounded-xl border border-slate-200 bg-slate-50/70 p-3 shadow-sm sm:rounded-2xl sm:p-4',
                        isRouteOverdue && 'border-amber-200 bg-amber-50/60'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => openRouteDirectionsForGroup(group, groupKey)}
                        className="w-full text-left"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                              {getRouteAreaLabel(group.stores)}
                            </p>
                            <h3 className="mt-1 text-base font-semibold text-slate-900">
                              {group.assignedManager?.full_name || 'Unassigned manager'}
                            </h3>
                          </div>
                          <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm">
                            {group.stores.length} store{group.stores.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        {isRouteOverdue ? (
                          <span className="mt-3 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-700">
                            <AlertCircle className="h-3.5 w-3.5" />
                            Past date
                          </span>
                        ) : null}
                      </button>

                      <div className="mt-4 rounded-[18px] border border-slate-200 bg-white p-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Planned Date
                          </span>
                          {isEditing ? (
                            <Input
                              type="date"
                              aria-label="Planned date"
                              defaultValue={group.plannedDate}
                              min={today}
                              max={`${currentYear + 1}-12-31`}
                              onBlur={e => {
                                if (!e.currentTarget.value) e.currentTarget.value = group.plannedDate
                                else void updateRouteDateForGroup(group, e.currentTarget.value)
                              }}
                              onKeyDown={e => {
                                if (e.key === 'Enter') e.currentTarget.blur()
                              }}
                              className="h-11 min-h-[44px] w-[170px] rounded-[14px] text-sm"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingRouteGroup(groupKey)}
                              className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700"
                            >
                              {group.plannedDate
                                ? formatPlannedRouteDate(group.plannedDate)
                                : 'Set date'}
                            </button>
                          )}
                        </div>
                      </div>

                      <details className="mt-4 space-y-2" open={isEditing || Boolean(search)}>
                        <summary className="cursor-pointer list-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Route stops ({group.stores.length})
                        </summary>
                        {group.stores.map((store) => {
                          const isStoreLoading = loading[store.id]
                          const currentOrder =
                            routeStoreOrder[groupKey] || group.stores.map((routeStore) => routeStore.id)
                          const orderedIndex = currentOrder.indexOf(store.id)
                          const canMoveUp = orderedIndex > 0
                          const canMoveDown = orderedIndex < group.stores.length - 1

                          return (
                            <div
                              key={store.id}
                              className="rounded-[18px] border border-slate-200 bg-white p-3"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-slate-900">
                                    {store.store_name}
                                  </p>
                                  {getDisplayStoreCode(store.store_code) && (
                                    <p className="mt-1 text-xs text-slate-500">
                                      {getDisplayStoreCode(store.store_code)}
                                    </p>
                                  )}
                                </div>
                                {isEditing && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleRemoveStoreFromRoute(store.id)}
                                    disabled={isStoreLoading}
                                    className="h-8 w-8 p-0 text-red-600 hover:bg-red-50 hover:text-red-700"
                                    title="Remove from route"
                                  >
                                    {isStoreLoading ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <X className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                )}
                              </div>

                              {isEditing && (
                                <div className="mt-3 flex gap-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleReorderStore(groupKey, store.id, 'up')}
                                    disabled={!canMoveUp}
                                    className="min-h-[40px] flex-1 rounded-xl"
                                  >
                                    <ChevronUp className="mr-1.5 h-4 w-4" />
                                    Earlier
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleReorderStore(groupKey, store.id, 'down')}
                                    disabled={!canMoveDown}
                                    className="min-h-[40px] flex-1 rounded-xl"
                                  >
                                    <ChevronDown className="mr-1.5 h-4 w-4" />
                                    Later
                                  </Button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </details>

                      <ExtraStops items={extras?.[groupKey]} />

                      <div className="mt-4 flex flex-wrap gap-2">
                        {isRouteOverdue ? (
                          <Button
                            variant="outline"
                            onClick={() => openOverdueRouteReview(groupKey)}
                            className="min-h-[44px] flex-1 rounded-2xl border-amber-200 bg-white text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                          >
                            <AlertCircle className="mr-2 h-4 w-4" />
                            Review
                          </Button>
                        ) : null}
                        <Button
                          variant="outline"
                          onClick={() => openRouteDirectionsForGroup(group, groupKey)}
                          className="min-h-[44px] flex-1 rounded-2xl border-slate-200 bg-white"
                        >
                          <Navigation className="mr-2 h-4 w-4" />
                          Directions
                        </Button>
                        {isEditing ? (
                          <Button
                            variant="outline"
                            onClick={() => setEditingRouteGroup(null)}
                            className="min-h-[44px] rounded-2xl border-slate-200 bg-white"
                          >
                            Done
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            onClick={() => setEditingRouteGroup(groupKey)}
                            className="min-h-[44px] rounded-2xl border-slate-200 bg-white"
                          >
                            <Edit2 className="mr-2 h-4 w-4" />
                            Edit
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          onClick={() => handleDeleteRouteGroup(group)}
                          className="min-h-[44px] rounded-2xl text-red-600 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden max-w-full rounded-md border border-slate-200 bg-white min-[1850px]:block">
              <div className="max-h-[460px] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 bg-white z-10 border-b border-slate-200">
                    <TableRow>
                      <TableHead>Stores</TableHead>
                      <TableHead>Region</TableHead>
                      <TableHead>Assigned Manager</TableHead>
                      <TableHead>Planned Date</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {matchingRoutes.map((group) => {
                      const groupKey = group._groupKey
                      const isRouteOverdue = isPlannedRoutePast(group.plannedDate)
                      
                      return (
                        <TableRow 
                          key={groupKey}
                          className={cn(
                            'cursor-pointer hover:bg-slate-50',
                            isRouteOverdue && 'bg-amber-50/40 hover:bg-amber-50'
                          )}
                          onClick={(e) => {
                            // Don't trigger if clicking on buttons or input fields
                            if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input')) {
                              return
                            }
                            openRouteDirectionsForGroup(group, groupKey)
                          }}
                        >
                          <TableCell className="font-medium">
                            <div className="flex flex-col gap-1">
                              {group.stores.map((store, storeIndex) => {
                                const isStoreLoading = loading[store.id]
                                const isEditing = editingRouteGroup === groupKey
                                const currentOrder = routeStoreOrder[groupKey] || group.stores.map(s => s.id)
                                const orderedIndex = currentOrder.indexOf(store.id)
                                const canMoveUp = orderedIndex > 0
                                const canMoveDown = orderedIndex < group.stores.length - 1
                                
                                return (
                                  <div key={store.id} className="flex items-center gap-2">
                                    {isEditing && (
                                      <>
                                        {/* Reorder controls */}
                                        <div className="flex flex-col gap-0.5">
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              handleReorderStore(groupKey, store.id, 'up')
                                            }}
                                            disabled={!canMoveUp}
                                            className="h-5 w-5 p-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30"
                                            title="Move up"
                                          >
                                            <ChevronUp className="h-3 w-3" />
                                          </Button>
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              handleReorderStore(groupKey, store.id, 'down')
                                            }}
                                            disabled={!canMoveDown}
                                            className="h-5 w-5 p-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30"
                                            title="Move down"
                                          >
                                            <ChevronDown className="h-3 w-3" />
                                          </Button>
                                        </div>
                                        {/* Remove button */}
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            handleRemoveStoreFromRoute(store.id)
                                          }}
                                          disabled={isStoreLoading}
                                          className="h-6 w-6 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                                          title="Remove from route"
                                        >
                                          {isStoreLoading ? (
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                          ) : (
                                            <X className="h-3 w-3" />
                                          )}
                                        </Button>
                                      </>
                                    )}
                                    <span>
                                      {store.store_name}
                                      {getDisplayStoreCode(store.store_code) && (
                                        <span className="text-gray-500 text-xs ml-2">({getDisplayStoreCode(store.store_code)})</span>
                                      )}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                            <ExtraStops items={extras?.[groupKey]} />
                          </TableCell>
                          <TableCell>{getRouteAreaLabel(group.stores)}</TableCell>
                          <TableCell>
                            {group.assignedManager?.full_name || '-'}
                          </TableCell>
                          <TableCell>
                            {editingRouteGroup === groupKey ? (
                              <Input
                                type="date"
                                aria-label="Planned date"
                                defaultValue={group.plannedDate}
                                min={today}
                                max={`${currentYear + 1}-12-31`}
                                onBlur={e => {
                                  if (!e.currentTarget.value) e.currentTarget.value = group.plannedDate
                                  else void updateRouteDateForGroup(group, e.currentTarget.value)
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') e.currentTarget.blur()
                                }}
                                className="w-40 h-8 text-sm"
                              />
                            ) : (
                              <div className="flex flex-col items-start gap-1.5">
                                <button type="button" className="min-h-11 hover:text-blue-700" onClick={() => setEditingRouteGroup(groupKey)} title="Click to edit date">
                                  {group.plannedDate ? formatPlannedRouteDate(group.plannedDate) : '-'}
                                </button>
                                {isRouteOverdue ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                                    <AlertCircle className="h-3 w-3" />
                                    Past date
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {editingRouteGroup === groupKey ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setEditingRouteGroup(null)}
                                  className="h-8"
                                >
                                  Done
                                </Button>
                              ) : (
                                <>
                                  {isRouteOverdue ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        openOverdueRouteReview(groupKey)
                                      }}
                                      className="h-8 w-8 p-0 text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                                      title="Review past planned route"
                                    >
                                      <AlertCircle className="h-4 w-4" />
                                    </Button>
                                  ) : null}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setEditingRouteGroup(groupKey)}
                                    className="h-8 w-8 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                    title="Edit route"
                                  >
                                    <Edit2 className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleDeleteRouteGroup(group)}
                                    className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                                    title="Delete entire route"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      </div>
      </div>

      <Dialog
        open={Boolean(activeOverdueRoute)}
        onOpenChange={(open) => {
          if (!open) closeOverdueRouteReview()
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Review Past Planned Route</DialogTitle>
            <DialogDescription>
              This route date has passed. Confirm the route is complete, or move it to a new planned date.
            </DialogDescription>
          </DialogHeader>

          {activeOverdueRoute ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-full bg-white text-amber-700 shadow-sm">
                    <AlertCircle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900">
                      {activeOverdueRoute.assignedManager?.full_name || 'Unassigned manager'}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      Planned for {formatPlannedRouteDate(activeOverdueRoute.plannedDate, 'EEEE, dd MMMM yyyy')}
                    </p>
                    <p className="mt-1 text-xs font-medium text-amber-800">
                      {getRouteAreaLabel(activeOverdueRoute.stores)} - {activeOverdueRoute.stores.length} store{activeOverdueRoute.stores.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Stores</p>
                <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {activeOverdueRoute.stores.map((store) => (
                    <div key={store.id} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm">
                      <span className="font-semibold text-slate-800">{store.store_name}</span>
                      {getDisplayStoreCode(store.store_code) ? (
                        <span className="text-xs font-medium text-slate-500">{getDisplayStoreCode(store.store_code)}</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="overdue-route-new-date" className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Change planned date
                </label>
                <Input
                  id="overdue-route-new-date"
                  type="date"
                  value={overdueRouteNewDate}
                  onChange={(event) => setOverdueRouteNewDate(event.target.value)}
                  min={getTodayDateInputValue()}
                  className="min-h-[44px]"
                />
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={closeOverdueRouteReview}
              disabled={isResolvingOverdueRoute}
            >
              Review Later
            </Button>
            <Button
              variant="outline"
              onClick={handleRescheduleOverdueRoute}
              disabled={isResolvingOverdueRoute || !overdueRouteNewDate}
              className="border-blue-200 text-blue-700 hover:bg-blue-50 hover:text-blue-800"
            >
              {isResolvingOverdueRoute ? 'Saving...' : 'Change Date'}
            </Button>
            <Button
              onClick={handleCompleteOverdueRoute}
              disabled={isResolvingOverdueRoute}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {isResolvingOverdueRoute ? 'Saving...' : 'Route Completed'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Route Directions Modal */}
      {selectedRouteForDirections && (
        <RouteDirectionsModal
          isOpen={!!selectedRouteForDirections}
          onClose={() => setSelectedRouteForDirections(null)}
          stores={selectedRouteForDirections.stores}
          managerHome={selectedRouteForDirections.managerHome}
          managerName={selectedRouteForDirections.managerName}
          plannedDate={selectedRouteForDirections.plannedDate}
          managerUserId={selectedRouteForDirections.managerUserId}
          region={selectedRouteForDirections.region}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Planned Route?</DialogTitle>
            <DialogDescription>
              {routeToDelete && routeToDelete.ids.length > 1 ? (
                <>
                  Are you sure you want to delete the entire route for <strong>{routeToDelete.name}</strong>?{' '}
                  This removes the bookings, saved visit times and breaks. The stores will be available to book again.
                </>
              ) : (
                <>
                  Are you sure you want to remove the planned route for <strong>{routeToDelete?.name}</strong>?{' '}
                  This removes the booking, saved visit times and breaks. The store will be available to book again.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeleteConfirmOpen(false)
                setRouteToDelete(null)
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDeleteRoute}
              disabled={loading[routeToDelete?.ids[0] || '']}
            >
              {loading[routeToDelete?.ids[0] || ''] ? 'Deleting...' : 'Delete Route'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
