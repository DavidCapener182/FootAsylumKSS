'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'

type Props = { children: ReactNode; printDocument?: 'cmp' | 'emp' }

// A4 dimensions in CSS pixels. Keep the document's column widths and line
// breaks intact when its container is narrower than a sheet of paper.
const portrait = 210 * 96 / 25.4
const landscape = 297 * 96 / 25.4

export function PlanPreview({ children, printDocument }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [fullSize, setFullSize] = useState(false)
  const [wide, setWide] = useState(false)

  useEffect(() => {
    if (!printDocument) return
    // Browser printing must use the same page layout as the PDF service.
    const className = `${printDocument}-print-document`
    document.body.classList.add(className)
    return () => document.body.classList.remove(className)
  }, [printDocument])

  useEffect(() => {
    const frame = container.current
    if (!frame) return
    const resize = () => setWidth(frame.clientWidth)
    setWide(Boolean(frame.querySelector(
      '.emp-page--landscape, .emp-ra-page--landscape, .emp-master-template-page--landscape, .cmp-master-template-page--landscape, .emp-radio-one-booklet-sheet'
    )))
    const observer = new ResizeObserver(resize)
    observer.observe(frame)
    resize()
    return () => observer.disconnect()
  }, [children])

  const canEnlarge = width > 0 && width < (wide ? landscape : portrait)
  const enlarged = canEnlarge && fullSize
  const scale = (size: number) => width && !enlarged ? Math.min(1, (width - 1) / size) : 1
  const style = {
    '--plan-portrait': scale(portrait),
    '--plan-landscape': scale(landscape),
  } as CSSProperties

  return (
    <div className="plan-preview">
      {printDocument && <style media="print">{'@page { size: A4; margin: 0; }'}</style>}
      {canEnlarge && (
        <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
          <span>{enlarged ? 'Scroll across the page' : 'Fit to width'}</span>
          <button
            type="button"
            onClick={() => setFullSize((value) => !value)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-900"
          >
            {enlarged ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            {enlarged ? 'Fit page' : 'Enlarge'}
          </button>
        </div>
      )}
      <div className="plan-preview-scroll" ref={container} style={style} role="region" aria-label="Document preview" tabIndex={enlarged ? 0 : undefined}>
        {children}
      </div>
    </div>
  )
}
