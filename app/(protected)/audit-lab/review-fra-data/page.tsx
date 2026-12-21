'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Loader2, CheckCircle2, XCircle, FileText, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { FRA_TEMPLATE_VARIANTS } from '@/lib/fra/template-profiles'
import { buildEditedDataFromExtracted, isPreOpeningReviewData, prepareReviewedFraData } from '@/lib/fra/review-data'
import { FRA_RISK_LIKELIHOOD_ORDER, FRA_RISK_CONSEQUENCE_ORDER, FRA_RISK_MATRIX, normalizeFRAManualRiskRatingOverride } from '@/lib/fra/risk-rating'

const REVIEW_DRAFT_STORAGE_PREFIX = 'fra-review-draft-v4'

function getReviewDraftStorageKey(instanceId: string) {
  return `${REVIEW_DRAFT_STORAGE_PREFIX}:${instanceId}`
}

function getBaseSignature(data: any): string {
  try {
    return JSON.stringify(buildEditedDataFromExtracted(data))
  } catch {
    return ''
  }
}


export default function ReviewFRADataPage({
  searchParams,
}: {
  searchParams: { instanceId?: string }
}) {
  const router = useRouter()
  const instanceId = searchParams?.instanceId
  const [extractedData, setExtractedData] = useState<any>(null)
  const [editedData, setEditedData] = useState<any>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creatingReport, setCreatingReport] = useState(false)
  const [showDebug, setShowDebug] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [draftRestored, setDraftRestored] = useState(false)

  useEffect(() => {
    if (!instanceId) {
      setError('Choose a fire risk assessment from the review list to open its details.')
      setLoading(false)
      return
    }

    // Persist last location so "Active Audits → Edit" can resume where the user left off.
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(`fra:last_location:${instanceId}`, window.location.pathname + window.location.search)
      } catch {
        // ignore storage failures
      }
    }

    const fetchData = async (retryCount = 0) => {
      try {
        setLoading(true)
        console.log('[REVIEW] Fetching extracted data for instance:', instanceId, 'retry:', retryCount)
        const response = await fetch(`/api/fra-reports/extract-data?instanceId=${instanceId}`)
        console.log('[REVIEW] Response status:', response.status)
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
          console.error('[REVIEW] API error:', errorData)
          throw new Error(errorData.error || `Failed to extract data (${response.status})`)
        }
        
        const data = await response.json()
        console.log('[REVIEW] Received data:', {
          hasPdfText: data.hasPdfText,
          hasDatabaseAudit: data.hasDatabaseAudit,
          pdfTextLength: data.pdfTextLength,
          pdfExtractedCount: data.pdfExtractedCount,
          dbExtractedCount: data.dbExtractedCount,
          fields: Object.keys(data).filter(k => !k.startsWith('_') && k !== 'sources' && k !== 'sourceQuestions' && k !== 'hasPdfText' && k !== 'hasDatabaseAudit' && k !== 'pdfTextLength' && k !== 'rawPdfText' && k !== 'pdfExtractedCount' && k !== 'dbExtractedCount')
        })
        
        // If no PDF text found, retry once after a short delay (PDF might still be processing after upload)
        if (!data.hasPdfText && !data.hasDatabaseAudit && retryCount < 1) {
          console.log('[REVIEW] No data yet, retrying once in 2 seconds...')
          await new Promise(resolve => setTimeout(resolve, 2000))
          return fetchData(retryCount + 1)
        }
        // After retries (or when we have data), show the page; do not retry again
        
        setExtractedData(data)

        const baseEditedData = buildEditedDataFromExtracted(data)
        const baseSignature = getBaseSignature(data)
        let mergedEditedData = baseEditedData
        let restoredDraft = false

        if (instanceId && typeof window !== 'undefined') {
          try {
            const rawDraft = window.localStorage.getItem(getReviewDraftStorageKey(instanceId))
            if (rawDraft) {
              const parsedDraft = JSON.parse(rawDraft)
              if (parsedDraft && typeof parsedDraft === 'object') {
                // v3 shape: { __meta: { baseSignature }, fields: {...} }
                const draftMeta = (parsedDraft as any).__meta
                const draftFields = (parsedDraft as any).fields
                if (
                  draftMeta
                  && typeof draftMeta === 'object'
                  && typeof draftMeta.baseSignature === 'string'
                  && draftMeta.baseSignature === baseSignature
                  && draftFields
                  && typeof draftFields === 'object'
                ) {
                  mergedEditedData = { ...baseEditedData, ...draftFields }
                  restoredDraft = true
                } else if (!(parsedDraft as any).__meta) {
                  // Legacy plain-object drafts are intentionally ignored to avoid stale parser collisions.
                  console.log('[REVIEW] Ignoring legacy local draft shape for parser consistency')
                }
              }
            }
          } catch (storageError) {
            console.warn('[REVIEW] Unable to restore local draft:', storageError)
          }
        }

        setEditedData(mergedEditedData)
        setDraftRestored(restoredDraft)
      } catch (err: any) {
        console.error('[REVIEW] Error loading extracted data:', err)
        setError(err.message || 'Failed to load extracted data')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [instanceId])

  useEffect(() => {
    if (!instanceId || !editedData || Object.keys(editedData).length === 0 || !extractedData) return
    if (typeof window === 'undefined') return

    try {
      const payload = {
        __meta: {
          baseSignature: getBaseSignature(extractedData),
          savedAt: new Date().toISOString(),
        },
        fields: editedData,
      }
      window.localStorage.setItem(getReviewDraftStorageKey(instanceId), JSON.stringify(payload))
    } catch (storageError) {
      console.warn('[REVIEW] Unable to persist local draft:', storageError)
    }
  }, [editedData, extractedData, instanceId])

  const updateField = (fieldKey: string, value: string) => {
    setEditedData((prev: Record<string, string>) => ({ ...prev, [fieldKey]: value }))
  }

  const handleCreateReport = async () => {
    if (!instanceId) return

    try {
      setCreatingReport(true)
      setSaveError(null)

      const reviewedData = prepareReviewedFraData(editedData, isPreOpeningReviewData(extractedData))
      const response = await fetch('/api/fra-reports/save-extracted-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId,
          extractedData: reviewedData,
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || data.details || `Failed to save (${response.status})`)
      }

      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(getReviewDraftStorageKey(instanceId))
      }

      // Navigate to the FRA report view with the saved data
      router.push(`/audit-lab/view-fra-report?instanceId=${instanceId}`)
    } catch (err: any) {
      console.error('Error creating report:', err)
      setSaveError(err.message || 'Failed to create report')
      setCreatingReport(false)
    }
  }

  const getSourceBadge = (source: string) => {
    const colors: Record<string, string> = {
      PDF: 'bg-blue-100 text-blue-800 border-blue-300',
      DATABASE: 'bg-purple-100 text-purple-800 border-purple-300',
      REVIEW: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      PRE_OPENING: 'bg-teal-100 text-teal-800 border-teal-300',
      BREMONT: 'bg-amber-100 text-amber-800 border-amber-300',
      DEFAULT: 'bg-amber-100 text-amber-800 border-amber-300',
      NOT_FOUND: 'bg-gray-100 text-gray-800 border-gray-300',
    }
    const color = colors[source] || 'bg-gray-100 text-gray-800 border-gray-300'
    return (
      <Badge className={`ml-2 ${color}`}>
        {source === 'NOT_FOUND' ? 'Not Found' : source === 'PRE_OPENING' ? 'Pre-opening' : source === 'BREMONT' ? 'Bremont' : source}
      </Badge>
    )
  }

  const getSourceQuestion = (fieldKey: string) => {
    const question = extractedData?.sourceQuestions?.[fieldKey]
    if (!question || typeof question !== 'string') return null
    return question
  }

  const renderFieldLabel = (title: string, fieldKey: string) => (
    <label className="block text-sm font-semibold text-slate-900 mb-2">
      <span className="inline-flex items-center gap-2 flex-wrap">
        <span>{title}</span>
        {extractedData?.sources?.[fieldKey] && getSourceBadge(extractedData.sources[fieldKey])}
      </span>
      {getSourceQuestion(fieldKey) && !['PRE_OPENING', 'BREMONT'].includes(extractedData?.sources?.[fieldKey]) ? (
        <span className="mt-1 block text-xs font-normal text-slate-500">
          Pulled from: {getSourceQuestion(fieldKey)}
        </span>
      ) : null}
    </label>
  )

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600 mx-auto mb-4" />
          <p className="text-slate-600">Preparing FRA data...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <XCircle className="h-8 w-8 text-red-600 mx-auto mb-4" />
          <p role="alert" className="text-red-800">{error}</p>
          <Link href="/audit-lab/review" className="mt-4 inline-flex min-h-11 items-center text-indigo-700 hover:underline">
            ← Back to Audits
          </Link>
        </div>
      </div>
    )
  }

  const isPreOpeningFRA = isPreOpeningReviewData(extractedData)
  const reviewedRisk = normalizeFRAManualRiskRatingOverride(editedData.manualRiskRatingOverride)
  const isBremontFRA =
    extractedData?.hasBremontData
    || extractedData?.fra_template_variant === FRA_TEMPLATE_VARIANTS.BREMONT_WATCHES
  const reviewDataTitle = isPreOpeningFRA
    ? 'Review New Store FRA Data'
    : isBremontFRA
      ? 'Review Bremont Watches FRA Data'
      : 'Review Extracted Data from H&S Audit'
  const reviewDataDescription = isPreOpeningFRA
    ? 'Please review the pre-opening information below. You can edit any fields before creating the FRA report.'
    : isBremontFRA
      ? 'Please review the Bremont Watches showroom/boutique information below. You can edit any fields before creating the FRA report.'
      : 'Please review the extracted information below. You can edit any fields before creating the FRA report.'
  const dataSourceTitle = isPreOpeningFRA ? 'Pre-opening FRA Data' : isBremontFRA ? 'Bremont Watches FRA Data' : 'Data Sources'

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="sticky top-0 z-10 flex items-center gap-4 bg-slate-900 text-white px-4 py-3 shadow">
        <Link href="/audit-lab" className="text-sm font-semibold uppercase tracking-wide">
          ← Back to Audits
        </Link>
        <span className="text-xs text-slate-300">
          {isPreOpeningFRA ? 'Review Pre-Opening FRA Data' : isBremontFRA ? 'Review Bremont Watches FRA Data' : 'Review Extracted Data'}
        </span>
      </div>

      <div className="max-w-4xl mx-auto p-6">
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {reviewDataTitle}
            </CardTitle>
            <p className="text-sm text-slate-600 mt-2">
              {reviewDataDescription}
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Data Source Info */}
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-blue-600" />
                    <span className="font-semibold text-blue-900">{dataSourceTitle}</span>
                  </div>
                  {extractedData?.hasPdfText && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowDebug(!showDebug)}
                      className="text-xs"
                    >
                      {showDebug ? 'Hide' : 'Show'} PDF Text
                    </Button>
                  )}
                </div>
                <div className="text-sm text-blue-800 space-y-1">
                  {isPreOpeningFRA || isBremontFRA ? (
                    <div className={`rounded border px-3 py-2 ${isPreOpeningFRA ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                      {isPreOpeningFRA
                        ? 'This FRA uses pre-opening defaults because the store is not yet open to the public and may not have a completed H&S audit.'
                        : 'This FRA uses Bremont Watches defaults for a retail showroom or boutique and does not require a Footasylum H&S audit.'}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <span>PDF Text:</span>
                        {extractedData?.hasPdfText ? (
                          <span className="text-green-700 font-semibold">✓ Found ({extractedData?.pdfTextLength} characters)</span>
                        ) : (
                          <span className="text-red-700 font-semibold">✗ Not found</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span>Database Audit:</span>
                        {extractedData?.hasDatabaseAudit ? (
                          <span className="text-green-700 font-semibold">✓ Found</span>
                        ) : (
                          <span className="text-red-700 font-semibold">✗ Not found</span>
                        )}
                      </div>
                    </>
                  )}
                  {draftRestored && (
                    <div className="mt-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
                      Restored unsaved edits from local draft after refresh.
                    </div>
                  )}
                  {extractedData && !extractedData.hasPdfText && !isPreOpeningFRA && (
                    <div className="mt-2 p-3 bg-amber-50 border border-amber-300 rounded text-sm text-amber-900">
                      <strong>No PDF text was extracted from the H&S audit.</strong>
                      <ul className="list-disc list-inside mt-2 space-y-0.5">
                        <li>Go back to the audit, remove the current PDF and upload the H&S audit PDF again (parsing works on Windows and Mac).</li>
                        <li>Or enter the information below manually and create the report.</li>
                      </ul>
                      <p className="mt-2">If you re-upload the same PDF and text still does not appear, check the server or browser console for errors.</p>
                    </div>
                  )}
                </div>
                {extractedData && Object.keys(extractedData).filter(k => !k.startsWith('_') && k !== 'sources' && k !== 'sourceQuestions' && k !== 'hasPdfText' && k !== 'hasDatabaseAudit' && k !== 'pdfTextLength').length === 0 && (
                  <div className="mt-3 p-2 bg-yellow-50 border border-yellow-200 rounded text-xs text-yellow-800">
                    ⚠️ No data was extracted. Please check the browser console for extraction logs, or manually enter the information below.
                  </div>
                )}
                {showDebug && extractedData?.hasPdfText && (
                  <div className="mt-4 p-3 bg-white border border-blue-200 rounded max-h-96 overflow-auto">
                    <div className="text-xs font-mono text-slate-700 whitespace-pre-wrap break-words">
                      {extractedData.rawPdfText || 'PDF text not available in response'}
                    </div>
                  </div>
                )}
              </div>

              {/* Store Manager */}
              <div>
                {renderFieldLabel('Store Manager / Person in Charge', 'storeManager')}
                <Textarea
                  value={editedData.storeManager || ''}
                  onChange={(e) => updateField('storeManager', e.target.value)}
                  placeholder="Store Manager name"
                  className="min-h-[60px]"
                />
              </div>

              {/* Assessment Date */}
              <div>
                {renderFieldLabel('Assessment Date (Conducted Date)', 'conductedDate')}
                <Textarea
                  value={editedData.conductedDate || ''}
                  onChange={(e) => updateField('conductedDate', e.target.value)}
                  placeholder="e.g., 22 Jan 2026"
                  className="min-h-[40px]"
                />
              </div>

              {/* Assessment Start Time */}
              <div>
                {renderFieldLabel('Assessment start time', 'assessmentStartTime')}
                <Textarea
                  value={editedData.assessmentStartTime || ''}
                  onChange={(e) => updateField('assessmentStartTime', e.target.value)}
                  placeholder="e.g., 12:00 pm"
                  className="min-h-[40px]"
                />
              </div>

              {/* Number of Floors */}
              <div>
                {renderFieldLabel('Number of Floors', 'numberOfFloors')}
                <Textarea
                  value={editedData.numberOfFloors || ''}
                  onChange={(e) => updateField('numberOfFloors', e.target.value)}
                  placeholder="e.g., 1"
                  className="min-h-[40px]"
                />
              </div>

              {/* Square Footage */}
              <div>
                {renderFieldLabel('Square Footage / Floor Area', 'squareFootage')}
                <Textarea
                  value={editedData.squareFootage || ''}
                  onChange={(e) => updateField('squareFootage', e.target.value)}
                  placeholder="e.g., 5000 sq ft"
                  className="min-h-[40px]"
                />
              </div>

              {/* Fire Panel Location */}
              <div>
                {renderFieldLabel('Fire Panel Location', 'firePanelLocation')}
                <Textarea
                  value={editedData.firePanelLocation || ''}
                  onChange={(e) => updateField('firePanelLocation', e.target.value)}
                  placeholder="e.g., Electrical cupboard by the rear fire door"
                  className="min-h-[60px]"
                />
              </div>

              {/* Fire Panel Faults */}
              <div>
                {renderFieldLabel('Fire Panel Faults Status', 'firePanelFaults')}
                <Textarea
                  value={editedData.firePanelFaults || ''}
                  onChange={(e) => updateField('firePanelFaults', e.target.value)}
                  placeholder="e.g., Yes / No / Panel status to be verified"
                  className="min-h-[60px]"
                />
              </div>

              {/* Emergency Lighting Switch Location */}
              <div>
                {renderFieldLabel('Emergency Lighting Test Switch Location', 'emergencyLightingSwitch')}
                <Textarea
                  value={editedData.emergencyLightingSwitch || ''}
                  onChange={(e) => updateField('emergencyLightingSwitch', e.target.value)}
                  placeholder="e.g., Electrical cupboard by the rear fire doors"
                  className="min-h-[60px]"
                />
              </div>

              {/* Fire exit routes / escape routes */}
              <div>
                {renderFieldLabel('Fire exit routes / escape routes', 'escapeRoutesEvidence')}
                <Textarea
                  value={editedData.escapeRoutesEvidence || ''}
                  onChange={(e) => updateField('escapeRoutesEvidence', e.target.value)}
                  placeholder="e.g., Observed during recent inspections: fire exits partially blocked... or leave blank if clear"
                  className="min-h-[120px]"
                />
              </div>

              {/* Combustible storage & escape routes */}
              <div>
                {renderFieldLabel('Combustible storage & escape routes', 'combustibleStorageEscapeCompromise')}
                <Textarea
                  value={editedData.combustibleStorageEscapeCompromise || ''}
                  onChange={(e) => updateField('combustibleStorageEscapeCompromise', e.target.value)}
                  placeholder="e.g., OK or Escape routes compromised"
                  className="min-h-[40px]"
                />
              </div>

              {/* Fire safety training */}
              <div>
                {renderFieldLabel('Fire safety training', 'fireSafetyTrainingNarrative')}
                <Textarea
                  value={editedData.fireSafetyTrainingNarrative || ''}
                  onChange={(e) => updateField('fireSafetyTrainingNarrative', e.target.value)}
                  placeholder="e.g., Fire safety training is delivered via induction and toolbox talks; improvements currently underway."
                  className="min-h-[120px]"
                />
              </div>

              {/* Fire doors & compartmentation */}
              <div>
                {renderFieldLabel('Fire doors & compartmentation', 'fireDoorsCondition')}
                <Textarea
                  value={editedData.fireDoorsCondition || ''}
                  onChange={(e) => updateField('fireDoorsCondition', e.target.value)}
                  placeholder="e.g., Good condition; intumescent strips present; not wedged open"
                  className="min-h-[120px]"
                />
              </div>

              {/* Weekly fire alarm tests */}
              <div>
                {renderFieldLabel('Weekly fire alarm tests', 'weeklyFireTests')}
                <Textarea
                  value={editedData.weeklyFireTests || ''}
                  onChange={(e) => updateField('weeklyFireTests', e.target.value)}
                  placeholder="e.g., Documented or Yes"
                  className="min-h-[80px]"
                />
              </div>

              {/* Monthly emergency lighting tests */}
              <div>
                {renderFieldLabel('Monthly emergency lighting tests', 'emergencyLightingMonthlyTest')}
                <Textarea
                  value={editedData.emergencyLightingMonthlyTest || ''}
                  onChange={(e) => updateField('emergencyLightingMonthlyTest', e.target.value)}
                  placeholder="e.g., Conducted or Yes"
                  className="min-h-[120px]"
                />
              </div>

              {/* Fire extinguishers serviced */}
              <div>
                {renderFieldLabel('Fire extinguishers serviced', 'fireExtinguisherService')}
                <Textarea
                  value={editedData.fireExtinguisherService || ''}
                  onChange={(e) => updateField('fireExtinguisherService', e.target.value)}
                  placeholder="e.g., Serviced and accessible"
                  className="min-h-[40px]"
                />
              </div>

              {/* Management review statement */}
              <div>
                {renderFieldLabel('Management review statement', 'managementReviewStatement')}
                <Textarea
                  value={editedData.managementReviewStatement || ''}
                  onChange={(e) => updateField('managementReviewStatement', e.target.value)}
                  placeholder="No explicit management review statement found in PDF (leave blank if not present)."
                  className="min-h-[80px]"
                />
              </div>

              {/* HIGH PRIORITY: Number of fire exits */}
              <div>
                {renderFieldLabel('Number of fire exits', 'numberOfFireExits')}
                <Textarea
                  value={editedData.numberOfFireExits || ''}
                  onChange={(e) => updateField('numberOfFireExits', e.target.value)}
                  placeholder="e.g., 2"
                  className="min-h-[40px]"
                />
              </div>

              {/* HIGH PRIORITY: Total staff employed */}
              <div>
                {renderFieldLabel('Total staff employed', 'totalStaffEmployed')}
                <Textarea
                  value={editedData.totalStaffEmployed || ''}
                  onChange={(e) => updateField('totalStaffEmployed', e.target.value)}
                  placeholder="e.g., 9"
                  className="min-h-[40px]"
                />
              </div>

              {/* HIGH PRIORITY: Maximum staff on site */}
              <div>
                {renderFieldLabel('Maximum staff on site at any time', 'maxStaffOnSite')}
                <Textarea
                  value={editedData.maxStaffOnSite || ''}
                  onChange={(e) => updateField('maxStaffOnSite', e.target.value)}
                  placeholder="e.g., 3"
                  className="min-h-[40px]"
                />
              </div>

              {/* HIGH PRIORITY: Young persons count */}
              <div>
                {renderFieldLabel('Young persons employed', 'youngPersonsCount')}
                <Textarea
                  value={editedData.youngPersonsCount || ''}
                  onChange={(e) => updateField('youngPersonsCount', e.target.value)}
                  placeholder="e.g., 1"
                  className="min-h-[40px]"
                />
              </div>

              {/* HIGH PRIORITY: Fire drill date */}
              <div>
                {renderFieldLabel('Last fire drill date', 'fireDrillDate')}
                <Textarea
                  value={editedData.fireDrillDate || ''}
                  onChange={(e) => updateField('fireDrillDate', e.target.value)}
                  placeholder="e.g., 15 July 2025"
                  className="min-h-[40px]"
                />
              </div>

              {/* HIGH PRIORITY: PAT testing status */}
              <div>
                {renderFieldLabel('PAT / electrical testing status', 'patTestingStatus')}
                <Textarea
                  value={editedData.patTestingStatus || ''}
                  onChange={(e) => updateField('patTestingStatus', e.target.value)}
                  placeholder="e.g., Satisfactory"
                  className="min-h-[40px]"
                />
              </div>

              {/* HIGH PRIORITY: Fixed wire test date */}
              <div>
                {renderFieldLabel('Fixed wire installation – date inspected/tested', 'fixedWireTestDate')}
                <Textarea
                  value={editedData.fixedWireTestDate || ''}
                  onChange={(e) => updateField('fixedWireTestDate', e.target.value)}
                  placeholder="e.g., 01/09/2025 or 1 September 2025"
                  className="min-h-[40px]"
                />
              </div>

              {/* MEDIUM PRIORITY: Exit signage condition */}
              <div>
                {renderFieldLabel('Exit signage condition', 'exitSignageCondition')}
                <Textarea
                  value={editedData.exitSignageCondition || ''}
                  onChange={(e) => updateField('exitSignageCondition', e.target.value)}
                  placeholder="e.g., Good condition"
                  className="min-h-[40px]"
                />
              </div>

              {/* MEDIUM PRIORITY: Compartmentation status */}
              <div>
                {renderFieldLabel('Compartmentation / ceiling tiles', 'compartmentationStatus')}
                <Textarea
                  value={editedData.compartmentationStatus || ''}
                  onChange={(e) => updateField('compartmentationStatus', e.target.value)}
                  placeholder="e.g., No breaches identified"
                  className="min-h-[120px]"
                />
              </div>

              {/* MEDIUM PRIORITY: Extinguisher service date */}
              <div>
                {renderFieldLabel('Last fire extinguisher service date', 'extinguisherServiceDate')}
                <Textarea
                  value={editedData.extinguisherServiceDate || ''}
                  onChange={(e) => updateField('extinguisherServiceDate', e.target.value)}
                  placeholder="e.g., 10 January 2025"
                  className="min-h-[40px]"
                />
              </div>

              {/* MEDIUM PRIORITY: Call point accessibility */}
              <div>
                {renderFieldLabel('Call point accessibility', 'callPointAccessibility')}
                <Textarea
                  value={editedData.callPointAccessibility || ''}
                  onChange={(e) => updateField('callPointAccessibility', e.target.value)}
                  placeholder="e.g., Accessible and unobstructed"
                  className="min-h-[40px]"
                />
              </div>
            </div>

            {isPreOpeningFRA && (
              <div className="mt-8 pt-6 border-t space-y-4">
                <h3 className="font-semibold text-slate-900">Assessor risk rating</h3>
                <p className="text-sm text-slate-600">Select the assessor’s likelihood and consequence and record the rationale. The overall rating is calculated from the existing matrix. Saving this judgement does not sign the assessment or approve opening.</p>
                <div>
                  <label htmlFor="fra-risk-likelihood" className="block text-sm font-medium mb-2">Likelihood of fire</label>
                  <select id="fra-risk-likelihood" value={editedData.manualRiskRatingOverride?.likelihood || ''} onChange={(e) => setEditedData((prev: any) => ({ ...prev, manualRiskRatingOverride: { ...prev.manualRiskRatingOverride, likelihood: e.target.value } }))} className="w-full border border-slate-300 rounded px-3 py-2 text-sm">
                    <option value="">Not selected</option>
                    {FRA_RISK_LIKELIHOOD_ORDER.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="fra-risk-consequence" className="block text-sm font-medium mb-2">Potential consequences of fire</label>
                  <select id="fra-risk-consequence" value={editedData.manualRiskRatingOverride?.consequence || ''} onChange={(e) => setEditedData((prev: any) => ({ ...prev, manualRiskRatingOverride: { ...prev.manualRiskRatingOverride, consequence: e.target.value } }))} className="w-full border border-slate-300 rounded px-3 py-2 text-sm">
                    <option value="">Not selected</option>
                    {FRA_RISK_CONSEQUENCE_ORDER.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                  <p className="mt-1 text-sm text-slate-600">Extreme Harm includes significant potential for serious injury or death.</p>
                </div>
                <div>
                  <label htmlFor="fra-risk-reason" className="block text-sm font-medium mb-2">Assessor rationale</label>
                  <Textarea id="fra-risk-reason" value={editedData.manualRiskRatingOverride?.reason || ''} onChange={(e) => setEditedData((prev: any) => ({ ...prev, manualRiskRatingOverride: { ...prev.manualRiskRatingOverride, reason: e.target.value } }))} className="min-h-[120px]" placeholder="Record the assessor’s reasoning for the selected likelihood and consequence" />
                </div>
                <p className="text-sm font-medium">Overall rating: {reviewedRisk ? FRA_RISK_MATRIX[reviewedRisk.likelihood][reviewedRisk.consequence] : 'Complete all three fields to calculate the assessor rating'}</p>
                <Button type="button" variant="outline" onClick={() => setEditedData((prev: any) => ({ ...prev, manualRiskRatingOverride: null }))}>Clear assessor rating</Button>
              </div>
            )}

            {saveError && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                {saveError}
              </div>
            )}
            <div className="mt-8 pt-6 border-t flex justify-end gap-3">
              <Link href="/audit-lab">
                <Button variant="outline">Cancel</Button>
              </Link>
              <Button
                onClick={handleCreateReport}
                disabled={creatingReport}
                className="bg-indigo-600 hover:bg-indigo-700"
              >
                {creatingReport ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Creating Report...
                  </>
                ) : (
                  <>
                    Create FRA Report
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
