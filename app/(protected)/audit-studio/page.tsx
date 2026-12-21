import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { STUDIO_ROLES, studioEnabled } from "@/lib/audit-studio/config";
import { AuditStudioWorkspace } from "@/components/audit-studio/workspace";

export default async function AuditStudioPage({ searchParams }: { searchParams: { audit?: string } }) {
  await requireRole(STUDIO_ROLES);
  if (!studioEnabled()) notFound();
  return <AuditStudioWorkspace openingVisit={!!searchParams.audit} />;
}
