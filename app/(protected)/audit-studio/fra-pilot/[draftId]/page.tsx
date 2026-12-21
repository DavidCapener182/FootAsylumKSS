import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { STUDIO_ROLES } from "@/lib/audit-studio/config";
import { StudioError, uuid } from "@/lib/audit-studio/server";
import { requireFraReviewer, storedDraft } from "@/lib/fra-pilot/server";
import { FraEditor } from "@/components/fra-pilot/editor";

export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: { draftId: string } }) {
  await requireRole(STUDIO_ROLES);
  await requireFraReviewer();
  if (!uuid.safeParse(params.draftId).success) notFound();
  try {
    const { draft } = await storedDraft(params.draftId);
    return <FraEditor key={draft.id} initial={draft} />;
  } catch (e) {
    if (e instanceof StudioError && e.status === 404) notFound();
    throw e;
  }
}
