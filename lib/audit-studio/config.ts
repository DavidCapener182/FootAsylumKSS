import type { UserRole } from "@/lib/auth";

// The visit, evidence and FRA publication checks in Postgres use the same roles.
export const STUDIO_ROLES: UserRole[] = ["admin", "ops"];

export function isStudioRole(role?: UserRole | null) {
  return !!role && STUDIO_ROLES.includes(role);
}

export function studioEnabled() {
  return process.env.NEXT_PUBLIC_AUDIT_STUDIO_ENABLED !== "false";
}
// Store visits create drafts. Only explicit FRA sign-off updates the store.
export function visitFraEnabled() {
  return studioEnabled() && process.env.NEXT_PUBLIC_AUDIT_FRA_ENABLED !== "false";
}
