import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { STUDIO_ROLES } from "@/lib/audit-studio/config";
import { DraftLink } from "@/components/fra-pilot/draft-link";
import { draftLinks, requireFraReviewer } from "@/lib/fra-pilot/server";

export const dynamic = "force-dynamic";
export default async function Page() {
  await requireRole(STUDIO_ROLES);
  await requireFraReviewer();
  const visits = await draftLinks();
  return (
    <div className="studio-surface fra-queue fra-stack">
      <Link href="/audit-studio" prefetch={false} className="fra-back">
        <ArrowLeft size={18} />
        Audit Studio
      </Link>
      <h1 className="studio-display">Fire risk assessments</h1>
      <p className="fra-copy">
        Completed store visits create drafts here. Signing an FRA saves the PDF to the store and updates the
        FRA tracker.
      </p>
      {!visits.length && (
        <div className="studio-panel fra-stack">
          <h2>No store visits to review yet</h2>
          <p>
            Finish a new store audit in Audit Studio. Its fire safety answers, notes and photos will appear
            here.
          </p>
          <Link href="/audit-studio" className="studio-button studio-primary">
            Go to store visits
          </Link>
        </div>
      )}
      {[false, true].map((signed) => {
        const rows = visits.filter((d) => !!d.signed === signed);
        if (!rows.length) return null;
        return (
          <section className="fra-stack" key={String(signed)}>
            <h2>
              {signed ? "Signed assessments" : "Awaiting review"} ({rows.length})
            </h2>
            {rows.map((row) => (
              <article className="studio-panel" key={row.sourceId}>
                <div>
                  <h3>{row.store}</h3>
                  <p className="fra-copy">
                    {row.code} · {row.date}
                  </p>
                </div>
                <DraftLink
                  id={row.sourceId}
                  initial={
                    row.draftId
                      ? { id: row.draftId, signed }
                      : { error: "This visit is complete. Prepare the missing draft." }
                  }
                />
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}
