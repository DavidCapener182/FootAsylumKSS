'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronsLeftRight, Columns2, Images, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { canCompare, revisitPhotos, type ComparisonPhoto, type Revisit } from '@/lib/audit/revisit-photos'
import { auditPhotoHref, readComparisonPhoto } from '@/lib/evidence/read-comparison-photo'

const dateLabel = (date: string) =>
  new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

type Props = {
  storeId: string
  original: { id: string; visit_date: string }
  rows: Revisit[]
  canViewAuditPhotos: boolean
}

export function RevisitComparison({ storeId, original, rows, canViewAuditPhotos }: Props) {
  const [open, setOpen] = useState(false)
  const visits = useMemo(() => revisitPhotos(rows, original.id), [rows, original.id])
  const includeAudit = canViewAuditPhotos && visits.some(photo => photo.date > original.visit_date)
  if (!includeAudit && !visits.some(a => visits.some(b => canCompare(a, b)))) return null

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-xl px-3 text-[#1d3228]">
          <Images size={17} aria-hidden /> Compare photos
        </Button>
      </DialogTrigger>
      <DialogContent className="flex min-w-0 flex-col gap-0 overflow-hidden bg-white p-0 md:top-[5dvh] md:max-h-[90dvh] md:max-w-4xl md:p-0">
        <header className="shrink-0 border-b px-4 pb-3 pr-14 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pr-16">
          <DialogTitle className="text-xl text-[#1d3228]">Compare photos</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-slate-600">
            Choose two photos of the same issue. Scores and findings stay unchanged.
          </DialogDescription>
        </header>
        {open && (
          <PhotoPicker storeId={storeId} historyId={original.id} visits={visits} includeAudit={includeAudit} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function PhotoPicker({
  storeId,
  historyId,
  visits,
  includeAudit,
}: {
  storeId: string
  historyId: string
  visits: ComparisonPhoto[]
  includeAudit: boolean
}) {
  const [originals, setOriginals] = useState<ComparisonPhoto[]>([])
  const [loading, setLoading] = useState(includeAudit)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const [beforeId, chooseBefore] = useState('')
  const [afterId, chooseAfter] = useState('')

  useEffect(() => {
    if (!includeAudit) return
    const controller = new AbortController()
    const params = new URLSearchParams({ storeId, photoHistoryId: historyId })
    setLoading(true)
    setError(false)
    void fetch('/api/audit-revisits?' + params, {
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    })
      .then(async response => {
        if (!response.ok) throw new Error()
        const { photos } = await response.json()
        if (!controller.signal.aborted) setOriginals(photos)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [storeId, historyId, includeAudit, attempt])

  const earlier = [...originals, ...visits].filter(a => visits.some(b => canCompare(a, b)))
  const before = earlier.find(photo => photo.id === beforeId)
  const later = before ? visits.filter(photo => canCompare(before, photo)) : []
  const after = later.find(photo => photo.id === afterId)
  return (
    <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:p-6">
      {loading && (
        <p role="status" className="text-sm">
          Checking for photos from the original audit…
        </p>
      )}
      {error && (
        <div role="alert" className="rounded-xl bg-red-50 px-3 text-sm text-red-900">
          Couldn’t check the original audit photos.{' '}
          <button type="button" className="min-h-11 underline" onClick={() => retry(n => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {!loading && !error && !earlier.length && (
        <p className="rounded-xl bg-[#f1f3ed] p-4 text-sm">
          No earlier photo is available for this audit. Comparison needs two distinct photos from different visit
          dates. Reports and previous versions remain available in the history.
        </p>
      )}
      {!!earlier.length && (
        <div className="grid gap-3 sm:grid-cols-2">
          <PhotoSelect
            label="Earlier photo"
            options={earlier}
            value={before}
            choose={id => {
              chooseBefore(id)
              chooseAfter('')
            }}
          />
          <PhotoSelect label="Later photo" options={later} value={after} choose={chooseAfter} />
        </div>
      )}
      {before && <PhotoPair key={before.id} storeId={storeId} before={before} after={after} />}
    </div>
  )
}

function PhotoSelect({
  label,
  options,
  value,
  choose,
}: {
  label: string
  options: ComparisonPhoto[]
  value?: ComparisonPhoto
  choose: (id: string) => void
}) {
  return (
    <div className="min-w-0">
      <label className="block text-sm font-semibold text-[#1d3228]">
        {label}
        <select
          className="mt-1 block min-h-12 w-full text-ellipsis rounded-xl border border-[#c6d1c4] bg-white px-2 text-base font-normal disabled:bg-slate-100"
          disabled={!options.length}
          value={value?.id || ''}
          onChange={event => choose(event.target.value)}
        >
          <option value="">{options.length ? 'Choose a photo' : 'Choose the earlier photo first'}</option>
          {options.map((photo, index) => (
            <option key={photo.id} value={photo.id}>
              {dateLabel(photo.date)} · {photo.source === 'audit' ? 'Audit' : 'Revisit'} · {index + 1}. {photo.name}
            </option>
          ))}
        </select>
      </label>
      {value?.detail && (
        <p className="mt-1.5 max-h-20 overflow-auto text-sm text-slate-600 [overflow-wrap:anywhere]">
          {value.detail}
        </p>
      )}
    </div>
  )
}

function usePhoto(storeId: string, photo?: ComparisonPhoto) {
  const [loaded, setLoaded] = useState<{ photo: ComparisonPhoto; url?: string; error?: string }>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!photo) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    setLoaded(undefined)
    void readComparisonPhoto(storeId, photo, controller.signal)
      .then(blob => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setLoaded({ photo, url: objectUrl })
      })
      .catch(reason => {
        if (!controller.signal.aborted)
          setLoaded({ photo, error: reason instanceof Error ? reason.message : 'Couldn’t load photo.' })
      })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [storeId, photo, attempt])

  // Never show the last file under a newly selected visit's name or date.
  const selected = loaded?.photo === photo ? loaded : undefined
  return {
    photo,
    url: selected?.url,
    error: selected?.error,
    retry: () => retry(n => n + 1),
    broken: () => {
      if (photo) setLoaded({ photo, error: 'Couldn’t display photo.' })
    },
  }
}

function PhotoPair({
  storeId,
  before,
  after,
}: {
  storeId: string
  before: ComparisonPhoto
  after?: ComparisonPhoto
}) {
  const first = usePhoto(storeId, before)
  const second = usePhoto(storeId, after)
  const [separate, setSeparate] = useState(false)
  const [position, move] = useState(50)
  const both = !!(first.url && second.url && !first.error && !second.error)
  const divider = both && !separate
  return (
    <div className="min-w-0 space-y-3">
      {both && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600">{divider ? 'Drag or use arrow keys.' : 'Both photos in full.'}</p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-xl px-3"
            onClick={() => setSeparate(!separate)}
          >
            {divider ? <Columns2 size={16} aria-hidden /> : <ChevronsLeftRight size={16} aria-hidden />}
            {divider ? 'View separately' : 'Show divider'}
          </Button>
        </div>
      )}
      <div
        className={
          divider
            ? 'relative h-[clamp(14rem,36dvh,30rem)] sm:h-[clamp(14rem,44dvh,32rem)] overflow-hidden rounded-xl bg-slate-900 focus-within:ring-2 focus-within:ring-green-700 focus-within:ring-offset-2'
            : 'grid gap-3 sm:grid-cols-2'
        }
      >
        {[first, second].map(
          ({ photo, url, error, retry, broken }, index) =>
            photo && (
              <div
                key={photo.id}
                className={
                  divider
                    ? 'absolute inset-0 bg-slate-900'
                    : 'relative min-w-0 overflow-hidden rounded-xl bg-slate-100'
                }
                style={divider && index === 1 ? { clipPath: `inset(0 0 0 ${position}%)` } : undefined}
              >
                {!divider && (
                  <p className="bg-[#1d3228] px-3 py-2 text-sm font-semibold text-white">
                    {index ? 'Later' : 'Earlier'} · {dateLabel(photo.date)}
                  </p>
                )}
                {error ? (
                  <div role="alert" className="p-4 text-sm text-red-900">
                    <p>{error}</p>
                    <button type="button" onClick={retry} className="min-h-11 underline">
                      Retry photo
                    </button>
                  </div>
                ) : !url ? (
                  <p role="status" className="flex min-h-40 items-center justify-center gap-2 text-sm">
                    <Loader2 size={18} className="motion-safe:animate-spin" aria-hidden /> Loading photo…
                  </p>
                ) : (
                  // Authenticated blobs must remain in this browser.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    alt={`${index ? 'Later' : 'Earlier'} · ${dateLabel(photo.date)} · ${photo.name}`}
                    src={url}
                    onError={broken}
                    className={
                      divider ? 'h-full w-full object-contain' : 'mx-auto max-h-[48dvh] w-full object-contain'
                    }
                  />
                )}
              </div>
            )
        )}
        {divider && (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_#000]"
              style={{ left: position + '%' }}
            >
              <span className="absolute left-1/2 top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-[#1d3228] text-[#d6fa88] shadow-lg">
                <ChevronsLeftRight size={23} />
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={position}
              aria-label="Photo comparison divider"
              aria-valuetext={`${position}% earlier, ${100 - position}% later`}
              onChange={event => move(event.target.valueAsNumber)}
              className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
            />
          </>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[first, second].map(
          ({ photo, url, error }, index) =>
            photo &&
            url &&
            !error && (
              <div className={index ? 'col-start-2 text-right' : ''} key={photo.id}>
                {divider && (
                  <p className="text-xs text-slate-700">
                    {index ? 'Later' : 'Earlier'} · {dateLabel(photo.date)}
                  </p>
                )}
                <a
                  className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                  href={photo.source === 'audit' ? auditPhotoHref(photo) + '?original' : url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open {index ? 'later' : 'earlier'} original
                </a>
              </div>
            )
        )}
      </div>
    </div>
  )
}
