'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

/** Display the saved bytes without relying on an embedded browser PDF plug-in. */
export type PdfPageControls = { page: number; total: number; loading: boolean; goToPage: (page: number) => void }

export function SavedFraPdfViewer({ url, label = "Saved FRA PDF", initialPage = 1, onPageReady, renderControls }: {
  url: string; label?: string; initialPage?: number; onPageReady?: (page: number) => void; renderControls?: (controls: PdfPageControls) => ReactNode
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(initialPage)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const onReady = useRef(onPageReady)
  useEffect(() => { onReady.current = onPageReady }, [onPageReady])

  // A keyed canvas starts blank. Mark it busy in the same update as the
  // page change, before the browser has a chance to paint the next canvas.
  function goToPage(next: number) {
    if (!pdf || next === page || next < 1 || next > pdf.numPages || !Number.isInteger(next)) return
    setLoading(true)
    setPage(next)
  }

  useEffect(() => {
    let disposed = false
    let task: ReturnType<typeof import('pdfjs-dist')['getDocument']> | undefined
    setPdf(null)
    setPage(initialPage)
    setLoading(true)
    setError(null)
    // Load the pinned PDF.js browser build as native ESM. Webpack's minifier
    // cannot parse PDF.js 5's import.meta when it bundles this module.
    const moduleUrl = '/pdfjs/pdf.min.mjs'
    void (import(/* webpackIgnore: true */ moduleUrl) as Promise<typeof import('pdfjs-dist')>).then(async (pdfjs) => {
      if (disposed) return
      if (!pdfjs.GlobalWorkerOptions.workerPort) {
        const workerUrl = new URL('/pdfjs/pdf.worker.min.mjs', window.location.origin)
        pdfjs.GlobalWorkerOptions.workerPort = new Worker(workerUrl, { type: 'module' })
      }
      task = pdfjs.getDocument({ url, isEvalSupported: false })
      const document = await task.promise
      if (!disposed) setPdf(document)
    }).catch(() => {
      if (!disposed) {
        setError('The saved PDF could not be loaded. Retry or open the PDF in a new tab.')
        setLoading(false)
      }
    })
    return () => {
      disposed = true
      const loading = task
      if (!loading) return
      // When someone leaves a local preview immediately, PDF.js can still be
      // opening the blob. Terminating it mid-read throws in the shared worker.
      // Let that read settle in the background. Remote downloads still cancel.
      const release = () => loading.destroy()
      if (url.startsWith('blob:')) void loading.promise.then(release, release)
      else void release()
    }
  }, [url, attempt, initialPage])

  useEffect(() => {
    if (!pdf) return
    let disposed = false
    let render: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined
    setLoading(true)
    setError(null)
    void pdf.getPage(page).then(async (pdfPage) => {
      if (disposed || !canvas.current) return
      const target = canvas.current
      const viewport = pdfPage.getViewport({ scale: 1.5 })
      target.width = viewport.width
      target.height = viewport.height
      render = pdfPage.render({ canvas: target, viewport })
      await render.promise
      if (!disposed) {
        setLoading(false)
        onReady.current?.(page)
      }
    }).catch((reason) => {
      if (!disposed && reason?.name !== 'RenderingCancelledException') {
        setError('This PDF page could not be displayed. Retry or open the PDF in a new tab.')
        setLoading(false)
      }
    })
    return () => { disposed = true; render?.cancel() }
  }, [pdf, page])

  return <section data-viewing-document={pdf && !error && !loading ? `${label} · page ${page} of ${pdf.numPages}` : undefined} aria-label={label} className="overflow-hidden rounded border bg-slate-100">
    {renderControls ? renderControls({ page, total: pdf?.numPages || 0, loading, goToPage }) :
    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 border-b bg-white p-3">
      <button type="button" className="min-h-11 touch-manipulation rounded border px-3 py-1 disabled:opacity-40" disabled={!pdf || page <= 1 || loading} onClick={() => goToPage(page - 1)}>Previous page</button>
      <label className="flex items-center gap-2">Page
        <input aria-label="PDF page number" type="number" min={1} max={pdf?.numPages || 1} value={page} disabled={!pdf || loading}
          className="w-16 rounded border px-2 py-1"
          onChange={e => { const n = Number(e.target.value); goToPage(n) }} />
        <span>of {pdf?.numPages || '…'}</span>
      </label>
      <button type="button" className="min-h-11 touch-manipulation rounded border px-3 py-1 disabled:opacity-40" disabled={!pdf || page >= pdf.numPages || loading} onClick={() => goToPage(page + 1)}>Next page</button>
    </div>}
    {error && <div role="alert" className="p-6 text-center text-red-800">
      <p>{error}</p>
      <button type="button" className="mt-3 rounded border px-4 py-2" onClick={() => setAttempt(attempt + 1)}>Retry PDF</button>
      <a href={url} target="_blank" rel="noopener noreferrer" className="ml-4 underline">Open PDF in a new tab</a>
    </div>}
    <div key={renderControls ? page : undefined} className="relative min-h-64 max-h-[75vh] overflow-auto p-3" aria-busy={loading}>
      {loading && <div role="status" className="absolute inset-0 z-10 flex items-center justify-center bg-white/80 text-sm">Loading saved PDF…</div>}
      <canvas ref={canvas} role="img" aria-label={`${label} page ${page}`} className={`mx-auto h-auto max-w-full bg-white shadow ${error ? 'invisible' : ''}`} />
    </div>
  </section>
}
