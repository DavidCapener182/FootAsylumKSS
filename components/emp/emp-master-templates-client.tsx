'use client'

import { PlanPreview } from '@/components/plans/plan-preview'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  FileText,
  Map,
  MessageSquare,
  Phone,
  Printer,
  Radio,
  ScrollText,
  Shield,
  Clock,
  UserMinus,
  Users,
  Save,
  Trash2,
} from 'lucide-react'
import { EmpMasterTemplateDocument } from '@/components/emp/emp-master-template-document'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  getEmpMasterTemplateEventScope,
  getEmpVisibleMasterTemplatesForEvent,
  groupEmpMasterTemplatesByCategory,
  type EmpMasterTemplateDefinition,
  type EmpMasterTemplateIconKey,
} from '@/lib/emp/master-templates'
import {
  buildDeploymentMatrixSourcePageOverrides,
  buildSupervisorDeploymentTablePagesFromDeploymentCells,
  buildSupervisorDeploymentTablePagesFromDeploymentTablePages,
  getDeploymentMatrixSourcePageCount,
  refreshStaffSignInTablePagesForEvent,
  syncDeploymentMatrixEventPagesFromSourcePages,
  type EmpMasterTemplatePrefillData,
  type EmpMasterTemplatePlanPrefill,
} from '@/lib/emp/master-template-prefill'
import { getEmpStaffForEvent } from '@/lib/emp/event-staff'
import { cn } from '@/lib/utils'

const PREFILL_STORAGE_KEY = 'emp-master-template-prefill-v1'

type EmpMasterTemplateTablePagePrefill = {
  fields?: Record<string, string>
  tableCells?: Record<string, string>
}

type EmpMasterTemplateEventProfile = {
  id: string
  event_name: string
  event_date: string | null
  created_at?: string | null
  updated_at?: string | null
  prefill_data: {
    eventName?: string
    eventDate?: string
    templateFieldValues?: Record<string, Record<string, string>>
    templateTableCellValues?: Record<string, Record<string, string>>
    templateTablePageValues?: Record<string, EmpMasterTemplateTablePagePrefill[]>
  } | null
}

type StaffAssignmentOption = {
  value: string
  label: string
  mobileNumber?: string
}

type StoredEmpMasterTemplatePrefill = {
  planId?: string
  planTitle?: string
  eventName?: string
  eventDate?: string
  templateFieldValues?: Record<string, Record<string, string>>
  templateTableCellValues?: Record<string, Record<string, string>>
  templateTablePageValues?: Record<string, EmpMasterTemplateTablePagePrefill[]>
}

type SharedEventPrefillData = NonNullable<EmpMasterTemplateEventProfile['prefill_data']>

const iconMap: Record<EmpMasterTemplateIconKey, typeof Shield> = {
  shield: Shield,
  radio: Radio,
  users: ClipboardCheck,
  list: ScrollText,
  alert: AlertTriangle,
  map: Map,
  phone: Phone,
  clock: Clock,
  message: MessageSquare,
  clipboard: ClipboardCheck,
  'user-minus': UserMinus,
  eye: Eye,
  document: FileText,
  team: Users,
}

function getPrefilledTableRowCount(tableCells: Record<string, string> | undefined) {
  const rowIndexes = Object.entries(tableCells || {})
    .filter(([, value]) => String(value || '').trim())
    .map(([cellKey]) => Number.parseInt(cellKey.split(':')[0] || '', 10))
    .filter((rowIndex) => Number.isFinite(rowIndex) && rowIndex >= 0)

  return rowIndexes.length ? Math.max(...rowIndexes) + 1 : 0
}

function getEditableTableRowCount(template: EmpMasterTemplateDefinition | null, tableCells: Record<string, string> | undefined) {
  if (!template || template.kind !== 'table') return 0
  return Math.max(template.emptyRows, getPrefilledTableRowCount(tableCells))
}

function normalizeStaffCompany(value: string | undefined) {
  return String(value || '').replace(/\s+\(continued\)$/i, '').trim()
}

function getStaffAssignmentOptions(pages: EmpMasterTemplateTablePagePrefill[] | undefined): StaffAssignmentOption[] {
  const seen = new Set<string>()
  const options: StaffAssignmentOption[] = []
  const pageList = pages || []

  pageList.forEach((page) => {
    const company = normalizeStaffCompany(page.fields?.Company)
    Object.entries(page.tableCells || {})
      .filter(([cellKey, value]) => cellKey.endsWith(':staff_name') && String(value || '').trim())
      .forEach(([, value]) => {
        const staffName = String(value || '').trim()
        const key = staffName.toLowerCase()
        if (seen.has(key)) return
        seen.add(key)
        options.push({
          value: staffName,
          label: company ? `${staffName} (${company})` : staffName,
        })
      })
  })

  return options
}

function getStaffContactOptions(eventName: string, planTitle = ''): StaffAssignmentOption[] {
  return getEmpStaffForEvent(eventName, planTitle).map((row) => ({
    value: row.staffName,
    label: row.company ? `${row.staffName} (${row.company})` : row.staffName,
    mobileNumber: row.mobileNumber || '',
  }))
}

function getPrefillStorageKey(planId?: string, presetId?: string) {
  if (presetId) return `${PREFILL_STORAGE_KEY}:preset:${presetId}`
  return planId ? `${PREFILL_STORAGE_KEY}:plan:${planId}` : `${PREFILL_STORAGE_KEY}:manual`
}

function normalizeEventProfileName(value: string | null | undefined) {
  return String(value || '').trim().toLowerCase()
}

function normalizeEventProfileDate(value: string | null | undefined) {
  return String(value || '').trim()
}

function getEventProfileName(profile: EmpMasterTemplateEventProfile) {
  return String(profile.prefill_data?.eventName || profile.event_name || '').trim()
}

function getEventProfileDate(profile: EmpMasterTemplateEventProfile) {
  return String(profile.prefill_data?.eventDate || profile.event_date || '').trim()
}

function findMatchingEventProfile(
  profiles: EmpMasterTemplateEventProfile[],
  eventName: string,
  eventDate: string
) {
  const normalizedName = normalizeEventProfileName(eventName)
  const normalizedDate = normalizeEventProfileDate(eventDate)
  if (!normalizedName) return null

  const nameMatches = profiles.filter((profile) => normalizeEventProfileName(getEventProfileName(profile)) === normalizedName)
  if (!nameMatches.length) return null

  if (normalizedDate) {
    const dateMatch = nameMatches.find((profile) => normalizeEventProfileDate(getEventProfileDate(profile)) === normalizedDate)
    if (dateMatch) return dateMatch
  }

  return nameMatches[0] || null
}

function upsertEventProfile(
  profiles: EmpMasterTemplateEventProfile[],
  eventProfile: EmpMasterTemplateEventProfile
) {
  const existingIndex = profiles.findIndex((profile) => profile.id === eventProfile.id)
  if (existingIndex === -1) return [eventProfile, ...profiles]

  return profiles.map((profile, index) => (index === existingIndex ? eventProfile : profile))
}

function parseStoredPrefill(raw: string | null): StoredEmpMasterTemplatePrefill | null {
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed as StoredEmpMasterTemplatePrefill : null
  } catch {
    return null
  }
}

function stripEventDateSuffix(value: string) {
  return String(value || '').trim().replace(/\s+-\s+\d{1,2}\/\d{1,2}\/20\d{2}\s*$/, '')
}

function sanitizeTemplateFieldValues(values: Record<string, Record<string, string>>) {
  const sanitized = {
    ...values,
    'uniform-ppe-allocation-log': {
      ...(values['uniform-ppe-allocation-log'] || {}),
    },
    'radio-kit-sign-out-sheet': {
      ...(values['radio-kit-sign-out-sheet'] || {}),
    },
    'incident-accident-form': {
      ...(values['incident-accident-form'] || {}),
    },
    'refusal-of-entry-ejection-log': {
      ...(values['refusal-of-entry-ejection-log'] || {}),
    },
    'suspicious-item-concern-report': {
      ...(values['suspicious-item-concern-report'] || {}),
    },
    'daily-security-brief': {
      ...(values['daily-security-brief'] || {}),
    },
    'duty-manager-debrief': {
      ...(values['duty-manager-debrief'] || {}),
    },
  }

  delete sanitized['uniform-ppe-allocation-log'].Company
  delete sanitized['uniform-ppe-allocation-log']['Sheet Managed By']
  delete sanitized['radio-kit-sign-out-sheet'].Company
  delete sanitized['radio-kit-sign-out-sheet']['Comms Manager']
  delete sanitized['incident-accident-form']['Reported By (Staff)']
  delete sanitized['incident-accident-form']['Date of Incident']
  delete sanitized['refusal-of-entry-ejection-log'].Supervisor
  delete sanitized['suspicious-item-concern-report']['Reported By']
  delete sanitized['suspicious-item-concern-report']['Date / Time']
  delete sanitized['daily-security-brief']['Duty Security Manager']
  if (sanitized['daily-security-brief']['Event Name & Date']) {
    sanitized['daily-security-brief']['Event Name & Date'] = stripEventDateSuffix(
      sanitized['daily-security-brief']['Event Name & Date']
    )
  }
  delete sanitized['duty-manager-debrief']['Completed By']
  if (sanitized['duty-manager-debrief']['Event Name & Date']) {
    sanitized['duty-manager-debrief']['Event Name & Date'] = stripEventDateSuffix(
      sanitized['duty-manager-debrief']['Event Name & Date']
    )
  }

  return sanitized
}

function sanitizeTablePageValues(
  values: Record<string, EmpMasterTemplateTablePagePrefill[]>,
  context: {
    eventName?: string
    planTitle?: string
    templateFieldValues?: Record<string, Record<string, string>>
  } = {}
) {
  return Object.fromEntries(
    Object.entries(values).map(([templateId, pages]) => {
      if (templateId === 'staff-sign-in-sign-out-sheet') {
        return [
          templateId,
          refreshStaffSignInTablePagesForEvent(pages, {
            eventName: context.eventName,
            planTitle: context.planTitle,
            fields: context.templateFieldValues?.[templateId],
          }),
        ]
      }

      if (templateId === 'deployment-matrix') {
        return [
          templateId,
          syncDeploymentMatrixEventPagesFromSourcePages(
            pages.map((page) => ({
              fields: page.fields || {},
              tableCells: Object.fromEntries(
                Object.entries(page.tableCells || {}).filter(([cellKey]) => !cellKey.endsWith(':required'))
              ),
            }))
          ),
        ]
      }

      if (templateId !== 'uniform-ppe-allocation-log' && templateId !== 'radio-kit-sign-out-sheet') {
        return [templateId, pages]
      }

      const datePageCounts = new globalThis.Map<string, number>()
      const sanitizedPages = pages.map((page) => ({
          fields: Object.fromEntries(
            Object.entries(page.fields || {}).filter(([label]) => label !== 'Company')
          ),
          tableCells: {},
        }))
        .filter((page, pageIndex) => {
          const dateKey = String(page.fields.Date || `undated-${Math.floor(pageIndex / 2)}`).trim()
          const currentCount = datePageCounts.get(dateKey) || 0
          if (currentCount >= 2) return false
          datePageCounts.set(dateKey, currentCount + 1)
          return true
        })

      return [templateId, sanitizedPages]
    })
  )
}

function sanitizeTemplateTableCellValues(values: Record<string, Record<string, string>>) {
  return Object.fromEntries(
    Object.entries(values).map(([templateId, tableCells]) => [
      templateId,
      Object.fromEntries(
        Object.entries(tableCells || {}).filter(([cellKey]) => {
          return templateId !== 'deployment-matrix' || !cellKey.endsWith(':required')
        })
      ),
    ])
  )
}

function mergeTemplateValueRecords(
  base: Record<string, Record<string, string>>,
  overrides: Record<string, Record<string, string>> | undefined
) {
  if (!overrides || typeof overrides !== 'object') return sanitizeTemplateFieldValues(base)

  return sanitizeTemplateFieldValues(Object.fromEntries(
    Array.from(new Set([...Object.keys(base), ...Object.keys(overrides)])).map((templateId) => [
      templateId,
      {
        ...(base[templateId] || {}),
        ...(overrides[templateId] || {}),
      },
    ])
  ))
}

function mergeTemplateTableCellValues(
  base: Record<string, Record<string, string>>,
  overrides: Record<string, Record<string, string>> | undefined
) {
  if (!overrides || typeof overrides !== 'object') return sanitizeTemplateTableCellValues(base)

  return sanitizeTemplateTableCellValues(Object.fromEntries(
    Array.from(new Set([...Object.keys(base), ...Object.keys(overrides)])).map((templateId) => [
      templateId,
      {
        ...(base[templateId] || {}),
        ...(overrides[templateId] || {}),
      },
    ])
  ))
}

function mergeTablePageValues(
  base: Record<string, EmpMasterTemplateTablePagePrefill[]>,
  overrides: Record<string, EmpMasterTemplateTablePagePrefill[]> | undefined,
  context: {
    eventName?: string
    planTitle?: string
    templateFieldValues?: Record<string, Record<string, string>>
  } = {}
) {
  if (!overrides || typeof overrides !== 'object') return sanitizeTablePageValues(base, context)

  return sanitizeTablePageValues(Object.fromEntries(
    Array.from(new Set([...Object.keys(base), ...Object.keys(overrides)])).map((templateId) => {
      const basePages = base[templateId] || []
      const overridePages = Array.isArray(overrides[templateId]) ? overrides[templateId] : []
      const pageCount = Math.max(basePages.length, overridePages.length)

      return [
        templateId,
        Array.from({ length: pageCount }).map((_, pageIndex) => ({
          fields: {
            ...(basePages[pageIndex]?.fields || {}),
            ...(overridePages[pageIndex]?.fields || {}),
          },
          tableCells: {
            ...(basePages[pageIndex]?.tableCells || {}),
            ...(overridePages[pageIndex]?.tableCells || {}),
          },
        })),
      ]
    })
  ), context)
}

export function EmpMasterTemplatesClient({
  initialPlanPrefill = null,
  initialPresetId = '',
  initialPresetTitle = '',
  initialPresetPrefill = null,
  allowedTemplateIds,
}: {
  initialPlanPrefill?: EmpMasterTemplatePlanPrefill | null
  initialPresetId?: string
  initialPresetTitle?: string
  initialPresetPrefill?: EmpMasterTemplatePrefillData | null
  allowedTemplateIds?: string[]
}) {
  const initialPrefillData = initialPlanPrefill?.prefillData || initialPresetPrefill || undefined
  const hasPresetPrefill = Boolean(initialPresetPrefill)
  const shouldUseEventProfiles = !hasPresetPrefill
  const prefillSourceTitle = initialPlanPrefill?.planTitle || initialPresetTitle
  const initialVisibleTemplates = getEmpVisibleMasterTemplatesForEvent({
    eventName: initialPrefillData?.eventName,
    planTitle: prefillSourceTitle,
  }).filter((template) => !allowedTemplateIds?.length || allowedTemplateIds.includes(template.id))
  const initialTemplateId = initialVisibleTemplates.some((template) => template.id === initialPresetId)
    ? initialPresetId
    : initialVisibleTemplates[0]?.id ?? ''
  const [activeTemplateId, setActiveTemplateId] = useState(initialTemplateId)
  const [eventName, setEventName] = useState(initialPrefillData?.eventName || '')
  const [eventDate, setEventDate] = useState(initialPrefillData?.eventDate || '')
  const [detailsModalOpen, setDetailsModalOpen] = useState(false)
  const [bulkModalOpen, setBulkModalOpen] = useState(false)
  const [templateFieldValues, setTemplateFieldValues] = useState<Record<string, Record<string, string>>>(
    sanitizeTemplateFieldValues(initialPrefillData?.templateFieldValues || {})
  )
  const [templateTableCellValues, setTemplateTableCellValues] = useState<Record<string, Record<string, string>>>(
    sanitizeTemplateTableCellValues(initialPrefillData?.templateTableCellValues || {})
  )
  const [templateTablePageValues, setTemplateTablePageValues] = useState<Record<string, EmpMasterTemplateTablePagePrefill[]>>(
    sanitizeTablePageValues(initialPrefillData?.templateTablePageValues || {}, {
      eventName: initialPrefillData?.eventName,
      planTitle: prefillSourceTitle,
      templateFieldValues: initialPrefillData?.templateFieldValues,
    })
  )
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([])
  const [isBulkDownloading, setIsBulkDownloading] = useState(false)
  const [isActiveDownloading, setIsActiveDownloading] = useState(false)
  const [eventProfiles, setEventProfiles] = useState<EmpMasterTemplateEventProfile[]>([])
  const [eventProfilesLoaded, setEventProfilesLoaded] = useState(false)
  const [activeEventProfileId, setActiveEventProfileId] = useState('')
  const [isSavingEventProfile, setIsSavingEventProfile] = useState(false)
  const storageKey = useMemo(
    () => getPrefillStorageKey(initialPlanPrefill?.planId, initialPresetId),
    [initialPlanPrefill?.planId, initialPresetId]
  )
  const [loadedStorageKey, setLoadedStorageKey] = useState('')
  const activeEventProfileIdRef = useRef('')
  const autosaveTimerRef = useRef<number | null>(null)
  const hasAppliedInitialSharedProfileRef = useRef(false)
  const isApplyingSharedProfileRef = useRef(false)
  const isSavingSharedProfileRef = useRef(false)
  const lastSharedPayloadRef = useRef('')
  const lastSharedUpdatedAtRef = useRef('')
  const allowedTemplateIdSet = useMemo(
    () => allowedTemplateIds?.length ? new Set(allowedTemplateIds) : null,
    [allowedTemplateIds]
  )
  const visibleTemplates = useMemo(() => {
    const scopedTemplates = getEmpVisibleMasterTemplatesForEvent({
      eventName,
      planTitle: prefillSourceTitle,
    })
    return allowedTemplateIdSet
      ? scopedTemplates.filter((template) => allowedTemplateIdSet.has(template.id))
      : scopedTemplates
  }, [allowedTemplateIdSet, eventName, prefillSourceTitle])
  const eventTemplateScope = useMemo(
    () => getEmpMasterTemplateEventScope({ eventName, planTitle: prefillSourceTitle }),
    [eventName, prefillSourceTitle]
  )
  const templateGroups = useMemo(
    () => groupEmpMasterTemplatesByCategory(visibleTemplates).filter((group) => group.templates.length > 0),
    [visibleTemplates]
  )

  const activeTemplate = useMemo<EmpMasterTemplateDefinition | null>(
    () => visibleTemplates.find((template) => template.id === activeTemplateId) ?? visibleTemplates[0] ?? null,
    [activeTemplateId, visibleTemplates]
  )

  const templateInputLabels = (() => {
    if (!activeTemplate) return []
    if (activeTemplate.kind === 'table') return activeTemplate.infoFields.map((field) => field.label)
    if (activeTemplate.kind === 'narrative_form') return activeTemplate.headerFields.map((field) => field.label)
    if (activeTemplate.kind === 'incident_form' || activeTemplate.kind === 'emergency_action_plan' || activeTemplate.kind === 'suspicious_item_report') {
      return activeTemplate.infoRows.flatMap((row) => [row[0], row[1]])
    }
    return []
  })()

  const uniqueTemplateInputLabels = Array.from(new Set(templateInputLabels.map((label) => String(label || '').trim()).filter(Boolean)))
  const activeTemplateFields = activeTemplate ? templateFieldValues[activeTemplate.id] || {} : {}
  const activeTemplateTableCells = activeTemplate ? templateTableCellValues[activeTemplate.id] || {} : {}
  const activeTemplateTablePages = activeTemplate ? templateTablePageValues[activeTemplate.id] || [] : []
  const activeTemplateEditableTablePages =
    activeTemplate?.id === 'deployment-matrix'
      ? activeTemplateTablePages.slice(0, getDeploymentMatrixSourcePageCount(activeTemplateTablePages))
      : activeTemplateTablePages
  const activeTemplateEditableRows = getEditableTableRowCount(activeTemplate, activeTemplateTableCells)
  const staffAssignmentOptions = useMemo(
    () => getStaffAssignmentOptions(templateTablePageValues['staff-sign-in-sign-out-sheet']),
    [templateTablePageValues]
  )
  const contactStaffOptions = useMemo(
    () => getStaffContactOptions(eventName, initialPlanPrefill?.planTitle || ''),
    [eventName, initialPlanPrefill?.planTitle]
  )

  useEffect(() => {
    activeEventProfileIdRef.current = activeEventProfileId
  }, [activeEventProfileId])

  useEffect(() => {
    if (visibleTemplates.some((template) => template.id === activeTemplateId)) return

    const replacementTemplateId =
      activeTemplateId === 'radio-one-daily-security-brief' && eventTemplateScope === 'download-festival'
        ? 'download-festival-security-brief'
        : activeTemplateId === 'download-festival-security-brief' && eventTemplateScope === 'radio-one'
          ? 'radio-one-daily-security-brief'
          : ''
    const replacementTemplate = replacementTemplateId
      ? visibleTemplates.find((template) => template.id === replacementTemplateId)
      : null

    setActiveTemplateId(replacementTemplate?.id || visibleTemplates[0]?.id || '')
  }, [activeTemplateId, eventTemplateScope, visibleTemplates])

  const buildSharedPrefillData = useCallback((): SharedEventPrefillData => {
    const syncedTemplateTablePageValues = { ...templateTablePageValues }
    if (Array.isArray(syncedTemplateTablePageValues['staff-sign-in-sign-out-sheet'])) {
      syncedTemplateTablePageValues['staff-sign-in-sign-out-sheet'] = refreshStaffSignInTablePagesForEvent(
        syncedTemplateTablePageValues['staff-sign-in-sign-out-sheet'],
        {
          eventName,
          planTitle: prefillSourceTitle,
          fields: templateFieldValues['staff-sign-in-sign-out-sheet'],
        }
      )
    }
    if (Array.isArray(syncedTemplateTablePageValues['deployment-matrix'])) {
      syncedTemplateTablePageValues['deployment-matrix'] = syncDeploymentMatrixEventPagesFromSourcePages(
        syncedTemplateTablePageValues['deployment-matrix']
      )
    }

    return {
      eventName: eventName.trim(),
      eventDate,
      templateFieldValues,
      templateTableCellValues,
      templateTablePageValues: syncedTemplateTablePageValues,
    }
  }, [eventDate, eventName, prefillSourceTitle, templateFieldValues, templateTableCellValues, templateTablePageValues])

  useEffect(() => {
    const currentPages = templateTablePageValues['staff-sign-in-sign-out-sheet'] || []
    const refreshedPages = refreshStaffSignInTablePagesForEvent(currentPages, {
      eventName,
      planTitle: prefillSourceTitle,
      fields: templateFieldValues['staff-sign-in-sign-out-sheet'],
    })

    if (JSON.stringify(refreshedPages) === JSON.stringify(currentPages)) return

    setTemplateTablePageValues((previous) => ({
      ...previous,
      'staff-sign-in-sign-out-sheet': refreshedPages,
    }))
  }, [eventName, prefillSourceTitle, templateFieldValues, templateTablePageValues])

  const applySharedEventProfile = useCallback((profile: EmpMasterTemplateEventProfile) => {
    const prefill = profile.prefill_data || {}
    const nextEventName = String(prefill.eventName || profile.event_name || '')
    const nextEventDate = String(prefill.eventDate || profile.event_date || '')
    const nextTemplateFieldValues =
      prefill.templateFieldValues && typeof prefill.templateFieldValues === 'object'
        ? sanitizeTemplateFieldValues(prefill.templateFieldValues)
        : {}
    const nextTemplateTableCellValues =
      prefill.templateTableCellValues && typeof prefill.templateTableCellValues === 'object'
        ? sanitizeTemplateTableCellValues(prefill.templateTableCellValues)
        : {}
    const nextTemplateTablePageValues =
      prefill.templateTablePageValues && typeof prefill.templateTablePageValues === 'object'
        ? sanitizeTablePageValues(prefill.templateTablePageValues, {
            eventName: nextEventName,
            planTitle: prefillSourceTitle,
            templateFieldValues: nextTemplateFieldValues,
          })
        : {}

    isApplyingSharedProfileRef.current = true
    activeEventProfileIdRef.current = profile.id
    lastSharedUpdatedAtRef.current = profile.updated_at || ''
    lastSharedPayloadRef.current = JSON.stringify({
      eventName: nextEventName.trim(),
      eventDate: nextEventDate,
      templateFieldValues: nextTemplateFieldValues,
      templateTableCellValues: nextTemplateTableCellValues,
      templateTablePageValues: nextTemplateTablePageValues,
    })

    setActiveEventProfileId(profile.id)
    setEventName(nextEventName)
    setEventDate(nextEventDate)
    setTemplateFieldValues(nextTemplateFieldValues)
    setTemplateTableCellValues(nextTemplateTableCellValues)
    setTemplateTablePageValues(nextTemplateTablePageValues)
  }, [prefillSourceTitle])

  const loadEventProfiles = useCallback(async () => {
    if (!shouldUseEventProfiles) {
      setEventProfilesLoaded(true)
      return []
    }

    const response = await fetch('/api/emp/master-templates/events', { cache: 'no-store' })
    if (!response.ok) {
      setEventProfilesLoaded(true)
      return []
    }

    const payload = await response.json().catch(() => ({}))
    const profiles = Array.isArray(payload?.events) ? payload.events as EmpMasterTemplateEventProfile[] : []
    setEventProfiles(profiles)
    setEventProfilesLoaded(true)
    return profiles
  }, [shouldUseEventProfiles])

  const persistSharedEventProfile = useCallback(async ({
    prefillData = buildSharedPrefillData(),
    showAlert = false,
  }: {
    prefillData?: SharedEventPrefillData
    showAlert?: boolean
  } = {}) => {
    if (!shouldUseEventProfiles) return

    const trimmedEventName = String(prefillData.eventName || eventName || '').trim()
    if (!trimmedEventName) {
      if (showAlert) window.alert('Please add an event name before saving.')
      return
    }

    if (isSavingSharedProfileRef.current && !showAlert) return

    const serializedPrefillData = JSON.stringify({
      ...prefillData,
      eventName: trimmedEventName,
    })
    if (!showAlert && serializedPrefillData === lastSharedPayloadRef.current) return

    isSavingSharedProfileRef.current = true
    setIsSavingEventProfile(true)
    try {
      const response = await fetch('/api/emp/master-templates/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeEventProfileIdRef.current || undefined,
          eventName: trimmedEventName,
          eventDate: prefillData.eventDate || null,
          prefillData: {
            ...prefillData,
            eventName: trimmedEventName,
          },
        }),
      })

      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to save event profile')
      }

      const savedEvent = payload?.event as EmpMasterTemplateEventProfile | undefined
      if (savedEvent?.id) {
        activeEventProfileIdRef.current = savedEvent.id
        lastSharedUpdatedAtRef.current = savedEvent.updated_at || ''
        lastSharedPayloadRef.current = serializedPrefillData
        setActiveEventProfileId(savedEvent.id)
        setEventProfiles((previous) => upsertEventProfile(previous, savedEvent))
      }
    } catch (error: any) {
      if (showAlert) window.alert(error?.message || 'Failed to save event profile')
    } finally {
      isSavingSharedProfileRef.current = false
      setIsSavingEventProfile(false)
    }
  }, [buildSharedPrefillData, eventName, shouldUseEventProfiles])

  useEffect(() => {
    const stored = parseStoredPrefill(window.localStorage.getItem(storageKey))
    const legacyStored = parseStoredPrefill(window.localStorage.getItem(PREFILL_STORAGE_KEY))
    const matchingLegacyStored =
      !stored
      && !hasPresetPrefill
      && legacyStored
      && (!initialPlanPrefill || !legacyStored.eventName || legacyStored.eventName === initialPrefillData?.eventName)
        ? legacyStored
        : null
    const parsed = stored || matchingLegacyStored

    if (parsed) {
      if (typeof parsed.eventName === 'string') setEventName(parsed.eventName)
      if (typeof parsed.eventDate === 'string') setEventDate(parsed.eventDate)
      const parsedEventName = typeof parsed.eventName === 'string'
        ? parsed.eventName
        : initialPrefillData?.eventName || ''
      const parsedTemplateFieldValues =
        parsed.templateFieldValues && typeof parsed.templateFieldValues === 'object'
          ? sanitizeTemplateFieldValues(parsed.templateFieldValues)
          : initialPrefillData?.templateFieldValues
      setTemplateFieldValues((previous) => mergeTemplateValueRecords(previous, parsed.templateFieldValues))
      setTemplateTableCellValues((previous) => mergeTemplateTableCellValues(previous, parsed.templateTableCellValues))
      setTemplateTablePageValues((previous) => mergeTablePageValues(previous, parsed.templateTablePageValues, {
        eventName: parsedEventName,
        planTitle: prefillSourceTitle,
        templateFieldValues: parsedTemplateFieldValues,
      }))
    }

    setLoadedStorageKey(storageKey)
  }, [
    hasPresetPrefill,
    initialPlanPrefill,
    initialPrefillData?.eventName,
    initialPrefillData?.templateFieldValues,
    prefillSourceTitle,
    storageKey,
  ])

  useEffect(() => {
    loadEventProfiles().catch(() => {})
  }, [loadEventProfiles])

  useEffect(() => {
    if (!shouldUseEventProfiles) return
    if (!eventProfilesLoaded || loadedStorageKey !== storageKey || hasAppliedInitialSharedProfileRef.current) return

    const lookupEventName = eventName || initialPrefillData?.eventName || ''
    if (!lookupEventName.trim()) return

    const profile = findMatchingEventProfile(
      eventProfiles,
      lookupEventName,
      eventDate || initialPrefillData?.eventDate || ''
    )
    if (profile) {
      applySharedEventProfile(profile)
    }

    hasAppliedInitialSharedProfileRef.current = true
  }, [
    eventDate,
    eventName,
    eventProfiles,
    eventProfilesLoaded,
    initialPrefillData?.eventDate,
    initialPrefillData?.eventName,
    applySharedEventProfile,
    loadedStorageKey,
    shouldUseEventProfiles,
    storageKey,
  ])

  useEffect(() => {
    if (!shouldUseEventProfiles) return
    if (!eventProfilesLoaded || loadedStorageKey !== storageKey || !hasAppliedInitialSharedProfileRef.current) return

    if (isApplyingSharedProfileRef.current) {
      isApplyingSharedProfileRef.current = false
      return
    }

    const trimmedEventName = eventName.trim()
    if (!trimmedEventName) return

    const prefillData = buildSharedPrefillData()
    const serializedPrefillData = JSON.stringify({
      ...prefillData,
      eventName: trimmedEventName,
    })
    if (serializedPrefillData === lastSharedPayloadRef.current) return

    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current)
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null
      persistSharedEventProfile({ prefillData }).catch(() => {})
    }, 900)

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current)
        autosaveTimerRef.current = null
      }
    }
  }, [
    eventDate,
    eventName,
    eventProfilesLoaded,
    buildSharedPrefillData,
    persistSharedEventProfile,
    shouldUseEventProfiles,
    loadedStorageKey,
    storageKey,
    templateFieldValues,
    templateTableCellValues,
    templateTablePageValues,
  ])

  useEffect(() => {
    if (!shouldUseEventProfiles) return
    if (!eventProfilesLoaded || loadedStorageKey !== storageKey) return

    const refreshSharedEventProfile = async () => {
      const profiles = await loadEventProfiles()
      const activeProfileId = activeEventProfileIdRef.current
      const profile = activeProfileId
        ? profiles.find((item) => item.id === activeProfileId)
        : findMatchingEventProfile(profiles, eventName, eventDate)

      if (!profile || isSavingSharedProfileRef.current) return
      if (profile.updated_at && profile.updated_at === lastSharedUpdatedAtRef.current) return

      applySharedEventProfile(profile)
    }

    const refreshOnFocus = () => {
      refreshSharedEventProfile().catch(() => {})
    }
    const intervalId = window.setInterval(() => {
      refreshSharedEventProfile().catch(() => {})
    }, 12000)

    window.addEventListener('focus', refreshOnFocus)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('focus', refreshOnFocus)
    }
  }, [applySharedEventProfile, eventDate, eventName, eventProfilesLoaded, loadEventProfiles, loadedStorageKey, shouldUseEventProfiles, storageKey])

  useEffect(() => {
    if (loadedStorageKey !== storageKey) return

    const payload = JSON.stringify({
      planId: initialPlanPrefill?.planId,
      planTitle: initialPlanPrefill?.planTitle,
      eventName,
      eventDate,
      templateFieldValues,
      templateTableCellValues,
      templateTablePageValues,
    })
    window.localStorage.setItem(storageKey, payload)
  }, [
    eventDate,
    eventName,
    initialPlanPrefill?.planId,
    initialPlanPrefill?.planTitle,
    loadedStorageKey,
    storageKey,
    templateFieldValues,
    templateTableCellValues,
    templateTablePageValues,
  ])

  if (!activeTemplate) {
    return null
  }

  const updateActiveTemplateField = (label: string, value: string) => {
    setTemplateFieldValues((previous) => ({
      ...previous,
      [activeTemplate.id]: {
        ...(previous[activeTemplate.id] || {}),
        [label]: value,
      },
    }))
  }

  const getSupervisorDeploymentContext = () => {
    const deploymentFields = templateFieldValues['deployment-matrix'] || {}

    return {
      eventName: String(deploymentFields['Event Name'] || eventName || '').trim(),
      eventDate: String(deploymentFields.Date || eventDate || '').trim(),
    }
  }

  const syncSupervisorDeploymentPages = (deploymentCells: Record<string, string>) => {
    const supervisorPages = buildSupervisorDeploymentTablePagesFromDeploymentCells(
      deploymentCells,
      getSupervisorDeploymentContext()
    )

    setTemplateTablePageValues((previous) => ({
      ...previous,
      'supervisor-deployment': supervisorPages,
    }))
  }

  const buildSyncedSupervisorDeploymentPagesFromDeploymentPages = (deploymentPages: EmpMasterTemplateTablePagePrefill[]) => {
    return buildSupervisorDeploymentTablePagesFromDeploymentTablePages(
      deploymentPages.map((page) => ({
        ...page,
        fields: {
          ...(page.fields || {}),
          'Event Name': String(page.fields?.['Event Name'] || eventName || '').trim(),
          Date: String(page.fields?.Date || eventDate || '').trim(),
        },
      }))
    )
  }

  const getPrefillPayloadForActiveTemplate = () => ({
    eventName: eventName.trim(),
    eventDate,
    fields: activeTemplateFields,
    tableCells: activeTemplateTableCells,
    tablePages: activeTemplateTablePages,
  })

  const getPrefillPayloadForLinks = () => ({
    eventName: eventName.trim(),
    eventDate,
    fields: activeTemplateFields,
  })

  const updateActiveTemplateTableCell = (rowIndex: number, columnKey: string, value: string) => {
    const cellKey = `${rowIndex}:${columnKey}`
    setTemplateTableCellValues((previous) => {
      const templateCells = {
        ...(previous[activeTemplate.id] || {}),
        [cellKey]: value,
      }

      if (activeTemplate.id === 'deployment-matrix') {
        syncSupervisorDeploymentPages(templateCells)
      }

      return {
        ...previous,
        [activeTemplate.id]: templateCells,
      }
    })
  }

  const updateContactNameCell = (rowIndex: number, value: string) => {
    const selectedStaff = contactStaffOptions.find((option) => option.value === value)
    setTemplateTableCellValues((previous) => {
      const templateCells = {
        ...(previous['contact-and-cascade-list'] || {}),
        [`${rowIndex}:name`]: value,
        [`${rowIndex}:mobile`]: selectedStaff?.mobileNumber || '',
      }

      return {
        ...previous,
        'contact-and-cascade-list': templateCells,
      }
    })
  }

  const updateActiveTemplateTablePageCell = (pageIndex: number, rowIndex: number, columnKey: string, value: string) => {
    const cellKey = `${rowIndex}:${columnKey}`
    setTemplateTablePageValues((previous) => {
      const nextPages = [...(previous[activeTemplate.id] || [])]
      const currentPage = nextPages[pageIndex] || {}
      nextPages[pageIndex] = {
        ...currentPage,
        tableCells: {
          ...(currentPage.tableCells || {}),
          [cellKey]: value,
        },
      }
      const syncedPages = activeTemplate.id === 'deployment-matrix'
        ? syncDeploymentMatrixEventPagesFromSourcePages(nextPages)
        : nextPages

      const nextValues = {
        ...previous,
        [activeTemplate.id]: syncedPages,
      }

      if (activeTemplate.id === 'deployment-matrix') {
        nextValues['supervisor-deployment'] = buildSyncedSupervisorDeploymentPagesFromDeploymentPages(syncedPages)
      }

      return nextValues
    })
  }

  const getTablePageLabel = (page: EmpMasterTemplateTablePagePrefill, pageIndex: number) => {
    const parts = [
      page.fields?.Date,
      page.fields?.Company,
      page.fields?.['Supervisor / Zone'],
    ].map((part) => String(part || '').trim()).filter(Boolean)

    return parts.length ? parts.join(' - ') : `Page ${pageIndex + 1}`
  }

  const buildTemplateHrefForTemplate = (basePath: string, templateId: string) => {
    const params = new URLSearchParams({ templateId })
    const rawTablePages = templateTablePageValues[templateId] || []
    const tablePages = templateId === 'deployment-matrix'
      ? syncDeploymentMatrixEventPagesFromSourcePages(rawTablePages)
      : templateId === 'staff-sign-in-sign-out-sheet'
        ? refreshStaffSignInTablePagesForEvent(rawTablePages, {
            eventName,
            planTitle: prefillSourceTitle,
            fields: templateFieldValues[templateId],
          })
        : rawTablePages
    const prefillPayload = {
      eventName: eventName.trim(),
      eventDate,
      fields: templateFieldValues[templateId] || {},
      tableCells: templateTableCellValues[templateId] || {},
      tablePages,
    }
    const serializedPrefill = JSON.stringify(prefillPayload)
    if (initialPlanPrefill && serializedPrefill.length > 6000) {
      params.set('planId', initialPlanPrefill.planId)
      if (templateId === 'deployment-matrix' || templateId === 'supervisor-deployment') {
        const deploymentTablePages = templateId === 'deployment-matrix'
          ? tablePages
          : syncDeploymentMatrixEventPagesFromSourcePages(templateTablePageValues['deployment-matrix'] || [])
        const sourcePageOverrides = buildDeploymentMatrixSourcePageOverrides(
          deploymentTablePages,
          initialPrefillData?.templateTablePageValues?.['deployment-matrix'] || []
        )
        const serializedOverrides = JSON.stringify(sourcePageOverrides)
        if (serializedOverrides !== '[]') {
          params.set('deploymentOverrides', serializedOverrides)
        }
      }
    } else {
      params.set('prefill', serializedPrefill)
    }

    return `${basePath}?${params.toString()}`
  }

  const buildTemplateHref = (basePath: string) => buildTemplateHrefForTemplate(basePath, activeTemplate.id)

  const toggleTemplateSelection = (templateId: string) => {
    setSelectedTemplateIds((previous) =>
      previous.includes(templateId) ? previous.filter((id) => id !== templateId) : [...previous, templateId]
    )
  }

  const openBulkModal = () => {
    setSelectedTemplateIds((previous) => (previous.length ? previous : [activeTemplate.id]))
    setBulkModalOpen(true)
  }

  const selectAllTemplates = () => {
    setSelectedTemplateIds(visibleTemplates.map((template) => template.id))
  }

  const clearTemplateSelection = () => {
    setSelectedTemplateIds([])
  }

  const openSelectedPrintViews = () => {
    selectedTemplateIds.forEach((templateId) => {
      window.open(buildTemplateHrefForTemplate('/print/emp-master-template', templateId), '_blank', 'noopener,noreferrer')
    })
  }

  const downloadBlobResponse = async (response: Response, fallbackFilename: string) => {
    const blob = await response.blob()
    const contentDisposition = response.headers.get('Content-Disposition') || ''
    const filenameMatch = contentDisposition.match(/filename="([^"]+)"/i)
    const filename = filenameMatch?.[1] || fallbackFilename
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
  }

  const downloadActivePdf = async () => {
    if (isActiveDownloading) return
    setIsActiveDownloading(true)
    try {
      const response = await fetch('/api/emp/master-templates/generate-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadMode: 'single',
          templateIds: [activeTemplate.id],
          prefill: {
            eventName: eventName.trim(),
            eventDate,
            templateFieldValues,
            templateTableCellValues,
            templateTablePageValues,
          },
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload?.error || 'Failed to prepare PDF for download')
      }

      await downloadBlobResponse(response, activeTemplate.filename)
    } catch (error: any) {
      window.alert(error?.message || 'Failed to prepare PDF for download')
    } finally {
      setIsActiveDownloading(false)
    }
  }

  const downloadSelectedPdfs = async () => {
    if (!selectedTemplateIds.length || isBulkDownloading) return
    setIsBulkDownloading(true)
    try {
      const response = await fetch('/api/emp/master-templates/generate-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateIds: selectedTemplateIds,
          prefill: {
            eventName: eventName.trim(),
            eventDate,
            templateFieldValues,
            templateTableCellValues,
            templateTablePageValues,
          },
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload?.error || 'Failed to prepare selected PDFs for download')
      }

      await downloadBlobResponse(response, 'emp-master-templates.zip')
    } catch (error: any) {
      window.alert(error?.message || 'Failed to prepare selected PDFs for download')
    } finally {
      setIsBulkDownloading(false)
    }
  }

  const hasBulkSelection = selectedTemplateIds.length > 0

  const applyEventProfile = (profileId: string) => {
    const profile = eventProfiles.find((item) => item.id === profileId)
    if (!profile) {
      setActiveEventProfileId(profileId)
      activeEventProfileIdRef.current = profileId
      return
    }

    applySharedEventProfile(profile)
  }

  const saveEventProfile = async () => {
    await persistSharedEventProfile({ showAlert: true })
  }

  const deleteEventProfile = async () => {
    if (!activeEventProfileId) return
    if (!window.confirm('Delete this saved EMP event profile?')) return

    try {
      const response = await fetch(`/api/emp/master-templates/events?id=${encodeURIComponent(activeEventProfileId)}`, {
        method: 'DELETE',
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to delete event profile')
      }
      setActiveEventProfileId('')
      activeEventProfileIdRef.current = ''
      lastSharedPayloadRef.current = ''
      lastSharedUpdatedAtRef.current = ''
      await loadEventProfiles()
    } catch (error: any) {
      window.alert(error?.message || 'Failed to delete event profile')
    }
  }

  return (
    <div className="workspace-page-inset space-y-3 sm:space-y-6">
      <div className="workspace-intro rounded-xl border border-emerald-200 bg-emerald-50 p-3 sm:rounded-2xl sm:p-6">
        <div className="space-y-3 sm:space-y-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-end xl:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="workspace-title text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Master Templates</h1>
                <Badge variant="outline">
                  {visibleTemplates.length} {visibleTemplates.length === 1 ? 'document' : 'documents'}
                </Badge>
              </div>
              <p className="hidden max-w-3xl text-sm text-slate-600 sm:block">
                Blank event-day plans, checklists, logs, and briefing sheets ready for live-event printing.
              </p>
            </div>
            <a
              href={buildTemplateHref('/api/emp/master-templates/generate-pdf')}
              className={cn(buttonVariants({ variant: 'default' }), 'w-full bg-emerald-700 hover:bg-emerald-800 xl:w-auto')}
            >
              <Download className="mr-2 h-4 w-4" />
              Download Active PDF
            </a>
            <Button type="button" variant="outline" onClick={openBulkModal} className="w-full xl:w-auto">
              <Printer className="mr-2 h-4 w-4" />
              Select Documents
            </Button>
          </div>

          <div className="grid gap-3 rounded-md border border-emerald-200 bg-white/80 p-3 md:grid-cols-2">
            {prefillSourceTitle ? (
              <div className="md:col-span-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
                <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                  <span>
                    {initialPlanPrefill ? 'Using plan history details from' : 'Using document preset for'}{' '}
                    <span className="font-semibold">{prefillSourceTitle}</span>.
                  </span>
                  {initialPlanPrefill ? (
                    <a
                      href={`/admin/event-management-plans/${initialPlanPrefill.planId}`}
                      className="font-medium text-emerald-800 underline-offset-4 hover:underline"
                    >
                      Open EMP
                    </a>
                  ) : null}
                </div>
              </div>
            ) : null}

            {hasPresetPrefill ? (
              <div className="md:col-span-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
                Event name and date are blank. Location is set on each sign-in / sign-out sheet.
              </div>
            ) : (
              <>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="emp-master-template-event-profile" className="text-xs uppercase tracking-[0.12em] text-slate-600">
                    Saved EMP Event Profile
                  </Label>
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                    <select
                      id="emp-master-template-event-profile"
                      value={activeEventProfileId}
                      onChange={(event) => applyEventProfile(event.target.value)}
                      className="h-10 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 sm:min-w-[260px] sm:w-auto"
                    >
                      <option value="">New event profile</option>
                      {eventProfiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>
                          {profile.event_name}
                          {profile.event_date ? ` - ${profile.event_date}` : ''}
                        </option>
                      ))}
                    </select>
                    <Button type="button" variant="outline" onClick={saveEventProfile} disabled={isSavingEventProfile} className="w-full sm:w-auto">
                      <Save className="mr-2 h-4 w-4" />
                      {isSavingEventProfile ? 'Saving...' : 'Save Event'}
                    </Button>
                    <Button type="button" variant="outline" onClick={deleteEventProfile} disabled={!activeEventProfileId} className="w-full sm:w-auto">
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="emp-master-template-event-name" className="text-xs uppercase tracking-[0.12em] text-slate-600">
                    Event Name
                  </Label>
                  <Input
                    id="emp-master-template-event-name"
                    value={eventName}
                    onChange={(event) => {
                      const value = event.target.value
                      setEventName(value)
                      const eventLikeLabels = uniqueTemplateInputLabels.filter((label) => label.toLowerCase().includes('event'))
                      eventLikeLabels.forEach((label) => updateActiveTemplateField(label, value))
                    }}
                    placeholder="e.g. Footasylum Summer Event"
                    className="h-10 min-h-0 rounded-md bg-white"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="emp-master-template-event-date" className="text-xs uppercase tracking-[0.12em] text-slate-600">
                    Date
                  </Label>
                  <Input
                    id="emp-master-template-event-date"
                    type="date"
                    value={eventDate}
                    onChange={(event) => {
                      const value = event.target.value
                      setEventDate(value)
                      const dateLikeLabels = uniqueTemplateInputLabels.filter((label) => label.toLowerCase().includes('date'))
                      dateLikeLabels.forEach((label) => updateActiveTemplateField(label, value))
                    }}
                    className="h-10 min-h-0 rounded-md bg-white"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <label className="block rounded-xl border border-slate-200 bg-white p-4 xl:hidden">
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600">Choose document</span>
        <select aria-label="Choose document" value={activeTemplateId} onChange={(event) => setActiveTemplateId(event.target.value)} className="min-h-[44px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-950">
          {templateGroups.map((group) => <optgroup key={group.category} label={group.category}>{group.templates.map((template) => <option key={template.id} value={template.id}>{template.title}</option>)}</optgroup>)}
        </select>
      </label>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:gap-6 xl:grid-cols-[320px_minmax(0,1fr)] xl:items-start">
        <aside className="hidden min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white xl:sticky xl:top-6 xl:flex xl:max-h-[calc(100vh-3rem)] xl:flex-col">
          <div className="border-b border-slate-200 px-3 py-3 sm:px-5 sm:py-5">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Event Management
            </p>
            <h2 className="mt-1 text-base font-semibold text-slate-950 sm:mt-2 sm:text-lg">Event Documents</h2>
            <p className="mt-2 hidden text-sm leading-6 text-slate-600 sm:block">
              Choose a master document, then print or download the PDF when you need it.
            </p>
          </div>

          <div className="px-2 py-3 sm:px-3 sm:py-4 xl:min-h-0 xl:overflow-y-auto xl:overscroll-contain">
            {templateGroups.map((group) => (
              <div key={group.category} className="mb-5 last:mb-0">
                <div className="px-2 pb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                  {group.category}
                </div>

                <div className="space-y-1">
                  {group.templates.map((template) => {
                    const Icon = iconMap[template.icon]
                    const isActive = template.id === activeTemplate.id

                    return (
                      <button
                        key={template.id}
                        type="button"
                        onClick={() => setActiveTemplateId(template.id)}
                        className={cn(
                          'flex w-full items-start gap-2 rounded-md border px-2.5 py-2.5 text-left transition-colors sm:gap-3 sm:px-3 sm:py-3',
                          isActive
                            ? 'border-emerald-200 bg-emerald-50'
                            : 'border-transparent bg-white hover:border-slate-200 hover:bg-slate-50'
                        )}
                      >
                        <div
                          className={cn(
                            'mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md border',
                            isActive
                              ? 'border-emerald-200 bg-white text-emerald-700'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-950">{template.title}</div>
                          <div className="mt-1 text-xs leading-5 text-slate-500">{template.description}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <div className="min-w-0 space-y-3 sm:space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-3 sm:p-5">
            <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">{activeTemplate.title}</h2>
                  <Badge variant="outline">{activeTemplate.category}</Badge>
                  <Badge variant="secondary">
                    {activeTemplate.kind === 'radio_one_daily_brief_booklet'
                      ? 'A4 Booklet'
                      : activeTemplate.orientation === 'landscape'
                        ? 'A4 Landscape'
                        : 'A4 Portrait'}
                  </Badge>
                </div>
                <p className="max-w-3xl text-sm leading-6 text-slate-600">{activeTemplate.description}</p>
                <p className="break-words text-sm font-medium text-slate-500 [overflow-wrap:anywhere]">{activeTemplate.filename}</p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                <Button type="button" variant="outline" onClick={() => setDetailsModalOpen(true)} className="w-full sm:w-auto">
                  <Edit3 className="mr-2 h-4 w-4" />
                  Edit Document Details
                </Button>
                <a
                  href={buildTemplateHref('/print/emp-master-template')}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto')}
                >
                  <Printer className="mr-2 h-4 w-4" />
                  Print / Save as PDF
                </a>
                <Button
                  type="button"
                  onClick={downloadActivePdf}
                  disabled={isActiveDownloading}
                  className="w-full bg-emerald-700 hover:bg-emerald-800 sm:w-auto"
                >
                  <Download className="mr-2 h-4 w-4" />
                  {isActiveDownloading ? 'Preparing PDF...' : 'Download PDF'}
                </Button>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-500">
              Live Preview
            </div>
            <div className="overflow-auto bg-slate-200 p-2 sm:p-4 md:p-6">
              <PlanPreview>
                <EmpMasterTemplateDocument
                  template={activeTemplate}
                  prefillValues={getPrefillPayloadForActiveTemplate()}
                />
              </PlanPreview>
            </div>
          </section>
        </div>
      </div>

      <Dialog open={detailsModalOpen} onOpenChange={setDetailsModalOpen}>
        <DialogContent className="md:max-w-[96vw] md:w-[96vw] lg:max-w-[95vw] lg:w-[95vw] xl:max-w-[92vw] xl:w-[92vw]">
          <DialogHeader>
            <DialogTitle>Document Details</DialogTitle>
            <DialogDescription>
              Add template-specific details for {activeTemplate.title}. These values are saved locally and used in preview, print, and PDF.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 md:grid-cols-2">
            {uniqueTemplateInputLabels.length ? (
              uniqueTemplateInputLabels.map((label) => {
                const inputId = `emp-template-field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
                const lowerLabel = label.toLowerCase()
                const isDateField = lowerLabel.includes('date') && !lowerLabel.includes('event name')
                return (
                  <div key={label} className="space-y-2">
                    <Label htmlFor={inputId} className="text-xs uppercase tracking-[0.08em] text-slate-600">
                      {label}
                    </Label>
                    <Input
                      id={inputId}
                      type={isDateField ? 'date' : 'text'}
                      value={activeTemplateFields[label] || ''}
                      onChange={(event) => {
                        const value = event.target.value
                        updateActiveTemplateField(label, value)
                        if (lowerLabel.includes('event')) setEventName(value)
                        if (isDateField) setEventDate(value)
                      }}
                      className="h-10 min-h-0 rounded-md bg-white"
                    />
                  </div>
                )
              })
            ) : (
              <p className="text-sm text-slate-600">No additional fields are defined for this template.</p>
            )}
          </div>

          {activeTemplate.kind === 'table' ? (
            <div className="space-y-3 rounded-md border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">Table Cells (optional)</p>
              {activeTemplateEditableTablePages.length ? (
                <div className="max-h-[62vh] space-y-4 overflow-auto rounded-md border border-slate-200 p-3">
                  {activeTemplateEditableTablePages.map((page, pageIndex) => (
                    <div key={`modal-table-page-${pageIndex}`} className="overflow-hidden rounded-md border border-slate-200">
                      <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                        {getTablePageLabel(page, pageIndex)}
                      </div>
                      <div className="overflow-auto">
                        <table className="w-full min-w-[1400px] border-collapse text-xs">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-left font-semibold text-slate-700">
                                Row
                              </th>
                              {activeTemplate.columns.map((column) => (
                                <th key={column.key} className="border-b border-slate-200 px-2 py-2 text-left font-semibold text-slate-700">
                                  {column.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: activeTemplate.emptyRows }).map((_, rowIndex) => (
                              <tr key={`modal-page-${pageIndex}-row-${rowIndex}`} className="align-top">
                                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2 py-2 font-medium text-slate-600">
                                  {rowIndex + 1}
                                </td>
                                {activeTemplate.columns.map((column) => {
                                  const cellKey = `${rowIndex}:${column.key}`
                                  const cellValue = page.tableCells?.[cellKey] || ''
                                  const isDeploymentAssignmentCell =
                                    activeTemplate.id === 'deployment-matrix'
                                    && column.key === 'assigned'
                                    && staffAssignmentOptions.length > 0
                                  const hasCurrentAssignmentOption = staffAssignmentOptions.some((option) => option.value === cellValue)
                                  return (
                                    <td key={`modal-page-${pageIndex}-cell-${rowIndex}-${column.key}`} className="border-l border-slate-100 px-1 py-1">
                                      {isDeploymentAssignmentCell ? (
                                        <select
                                          value={cellValue}
                                          onChange={(event) => updateActiveTemplateTablePageCell(pageIndex, rowIndex, column.key, event.target.value)}
                                          className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                                          aria-label={`Assign staff to deployment page ${pageIndex + 1} row ${rowIndex + 1}`}
                                        >
                                          <option value="">Unassigned</option>
                                          {cellValue && !hasCurrentAssignmentOption ? (
                                            <option value={cellValue}>{cellValue}</option>
                                          ) : null}
                                          {staffAssignmentOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <Input
                                          value={cellValue}
                                          onChange={(event) => updateActiveTemplateTablePageCell(pageIndex, rowIndex, column.key, event.target.value)}
                                          className="h-9 min-h-0 rounded-md bg-white text-xs"
                                        />
                                      )}
                                    </td>
                                  )
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="max-h-[62vh] overflow-auto rounded-md border border-slate-200">
                  <table className="w-full min-w-[1400px] border-collapse text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-left font-semibold text-slate-700">
                          Row
                        </th>
                        {activeTemplate.columns.map((column) => (
                          <th key={column.key} className="border-b border-slate-200 px-2 py-2 text-left font-semibold text-slate-700">
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: activeTemplateEditableRows }).map((_, rowIndex) => (
                        <tr key={`modal-row-${rowIndex}`} className="align-top">
                          <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2 py-2 font-medium text-slate-600">
                            {rowIndex + 1}
                          </td>
                          {activeTemplate.columns.map((column) => {
                            const cellKey = `${rowIndex}:${column.key}`
                            const cellValue = activeTemplateTableCells[cellKey] || ''
                            const isDeploymentAssignmentCell =
                              activeTemplate.id === 'deployment-matrix'
                              && column.key === 'assigned'
                              && staffAssignmentOptions.length > 0
                            const hasCurrentAssignmentOption = staffAssignmentOptions.some((option) => option.value === cellValue)
                            const isContactNameCell =
                              activeTemplate.id === 'contact-and-cascade-list'
                              && column.key === 'name'
                              && contactStaffOptions.length > 0
                            const hasCurrentContactOption = contactStaffOptions.some((option) => option.value === cellValue)
                            return (
                              <td key={`modal-cell-${rowIndex}-${column.key}`} className="border-l border-slate-100 px-1 py-1">
                                {isDeploymentAssignmentCell ? (
                                  <select
                                    value={cellValue}
                                    onChange={(event) => updateActiveTemplateTableCell(rowIndex, column.key, event.target.value)}
                                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                                    aria-label={`Assign staff to deployment row ${rowIndex + 1}`}
                                  >
                                    <option value="">Unassigned</option>
                                    {cellValue && !hasCurrentAssignmentOption ? (
                                      <option value={cellValue}>{cellValue}</option>
                                    ) : null}
                                    {staffAssignmentOptions.map((option) => (
                                      <option key={option.value} value={option.value}>
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : isContactNameCell ? (
                                  <select
                                    value={cellValue}
                                    onChange={(event) => updateContactNameCell(rowIndex, event.target.value)}
                                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                                    aria-label={`Select contact name for row ${rowIndex + 1}`}
                                  >
                                    <option value="">Select staff</option>
                                    {cellValue && !hasCurrentContactOption ? (
                                      <option value={cellValue}>{cellValue}</option>
                                    ) : null}
                                    {contactStaffOptions.map((option) => (
                                      <option key={option.value} value={option.value}>
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <Input
                                    value={cellValue}
                                    onChange={(event) => updateActiveTemplateTableCell(rowIndex, column.key, event.target.value)}
                                    className="h-9 min-h-0 rounded-md bg-white text-xs"
                                  />
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" onClick={() => setDetailsModalOpen(false)}>
              Save Details
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkModalOpen} onOpenChange={setBulkModalOpen}>
        <DialogContent className="md:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Select Documents</DialogTitle>
            <DialogDescription>
              Choose the templates you want to print or download. Event details you entered are applied automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={selectAllTemplates}>
              Select all
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={clearTemplateSelection}>
              Clear
            </Button>
            <span className="text-sm text-slate-500">{selectedTemplateIds.length} selected</span>
          </div>

          <div className="max-h-[48vh] overflow-auto rounded-md border border-slate-200">
            <div className="divide-y divide-slate-100">
              {visibleTemplates.map((template) => {
                const checked = selectedTemplateIds.includes(template.id)
                const checkboxId = `emp-bulk-${template.id}`
                return (
                  <label key={template.id} htmlFor={checkboxId} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-slate-50">
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTemplateSelection(template.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{template.title}</p>
                      <p className="text-xs text-slate-500">{template.documentCode} - {template.filename}</p>
                    </div>
                  </label>
                )
              })}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={openSelectedPrintViews} disabled={!hasBulkSelection}>
              <Printer className="mr-2 h-4 w-4" />
              Print selected
            </Button>
            <Button type="button" onClick={downloadSelectedPdfs} disabled={!hasBulkSelection || isBulkDownloading}>
              <Download className="mr-2 h-4 w-4" />
              {isBulkDownloading ? 'Preparing download...' : 'Download selected PDFs'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
