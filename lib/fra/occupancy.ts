/** Occupancy and capacity for retail using standard and peak sq ft densities. */
export function occupancyFromFloorArea(areaSqFt: number): string {
  const roundedAreaSqFt = Math.round(areaSqFt)
  const standardPeople = Math.round(areaSqFt / 60)
  const peakPeople = Math.round(areaSqFt / 30)
  const areaLabel = roundedAreaSqFt.toLocaleString('en-GB')

  return [
    `Standard (60 sq ft/person): ${areaLabel} sq ft ÷ 60 = ~${standardPeople} people`,
    `Peak (30 sq ft/person): ${areaLabel} sq ft ÷ 30 = ~${peakPeople} people`,
  ].join('\n')
}
/** The visit has an explicit unit. Never use the legacy free-text area heuristic. */
export function visitOccupancy(site: { area: string; areaUnit: string }): string | null {
  const area = site.area.trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(area)) return null
  if (site.areaUnit !== 'm²' && site.areaUnit !== 'ft²') return null
  const sqft = Number(area.replace(/,/g, '')) * (site.areaUnit === 'm²' ? 10.7639 : 1)
  if (!Number.isFinite(sqft) || sqft <= 0) return null
  return occupancyFromFloorArea(sqft)
}
