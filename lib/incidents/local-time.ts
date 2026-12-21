/** Format the device's wall clock for an HTML datetime-local control. */
export function toLocalDateTimeInput(value: Date | string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
