// Audit Studio is available to admins unless explicitly disabled for a deployment.
// Role checks remain enforced by the page, navigation and server actions.
export function studioEnabled() {
  return process.env.NEXT_PUBLIC_AUDIT_STUDIO_ENABLED !== "false";
}
// Store visits create drafts. Only explicit FRA sign-off updates the store.
export function visitFraEnabled() {
  return studioEnabled() && process.env.NEXT_PUBLIC_AUDIT_FRA_ENABLED !== "false";
}
