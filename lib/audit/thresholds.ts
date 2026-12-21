/** H&S visits use the unrounded percentage. FRA judgements are independent. */
export const AUDIT_PASS_MARK = 75
export const AUDIT_WATCH_LIMIT = AUDIT_PASS_MARK + 5
export const AUDIT_WATCH_BAND = `${AUDIT_PASS_MARK}-${AUDIT_WATCH_LIMIT - 1}%`

export function isBelowAuditPassMark(score: number | null | undefined): boolean {
  return typeof score === 'number' && Number.isFinite(score) && score < AUDIT_PASS_MARK
}
