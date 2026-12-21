import type { KeyboardEvent } from 'react'

// WebKit doesn't consistently scroll a focused region with the arrow keys.
// Leave keys on links, form controls and other table content alone.
export function scrollAssessmentTable(event: KeyboardEvent<HTMLDivElement>) {
  const scroller = event.currentTarget
  if (event.target !== scroller || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (scroller.scrollWidth <= scroller.clientWidth) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  scroller.scrollLeft += event.key === 'ArrowLeft' ? -100 : 100
}
