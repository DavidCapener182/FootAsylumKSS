import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { readStored, StudioError } from "@/lib/audit-studio/server";
import { STUDIO_BUCKET } from "@/lib/audit-studio/template";
import { existingPdf, hash, reportVersion } from "./approval";
import { revisionSchema, stale, storedDraft, writeRevision } from "./server";
import { EvidenceError, renderVisitPdf, signReviewPdf } from "./render";
import { fileRole } from "./model";

export async function preparePdf(id: string, value: unknown) {
  let { revision } = z.object({ revision: revisionSchema }).strict().parse(value);
  const { draft, snapshot } = await storedDraft(id);
  let d = draft;
  if (d.revision !== revision) throw stale();
  const db = createAdminSupabaseClient();
  const bucket = db.storage.from(STUDIO_BUCKET);
  let pdf = await existingPdf(d, revision);
  let storeBefore;
  if (!d.signedOff) {
    const store = await db
      .from("fa_stores")
      .select("fire_risk_assessment_date,fire_risk_assessment_pdf_path")
      .eq("id", d.source.storeId)
      .eq("is_active", true)
      .single();
    if (store.error || !store.data)
      throw new StudioError("The store’s current assessment could not be checked. Please retry.", 503);
    storeBefore = {
      date: store.data.fire_risk_assessment_date ?? null,
      path: store.data.fire_risk_assessment_pdf_path ?? null,
    };
    // A superseded report layout or changed tracker record needs a fresh,
    // independently verifiable preview. Retain the old export unchanged.
    if (
      pdf &&
      (pdf.version !== reportVersion ||
        !pdf.storeBefore ||
        pdf.storeBefore.date !== storeBefore.date ||
        pdf.storeBefore.path !== storeBefore.path)
    ) {
      d = await writeRevision(d, { capture: d.capture, review: d.review });
      revision = d.revision;
      pdf = null;
    }
  }
  if (!pdf) {
    let bytes: Buffer;
    if (d.signedOff) {
      const preview = await existingPdf(d, d.signedOff.pdfRevision);
      if (!preview || preview.hash !== d.signedOff.sha256)
        throw new StudioError("The approved copy could not be verified.", 409);
      if (d.signedOff.issued)
        throw new StudioError("The saved signed assessment is unavailable. Please contact support.", 409);
      bytes = await signReviewPdf(preview.bytes, d.signedOff, true);
    } else {
      try {
        bytes = await renderVisitPdf(d, snapshot, readStored);
      } catch (e) {
        if (e instanceof EvidenceError) throw new StudioError(e.message, 422);
        console.error("FRA render failed", e instanceof Error ? e.name : "unknown");
        throw new StudioError("The PDF could not be prepared. Your draft is saved. Try again.", 503);
      }
    }
    const path = "fra-pilot/" + id + "/" + revision + "-" + randomUUID() + ".pdf";
    const digest = hash(bytes);
    const upload = await bucket.upload(path, bytes, { contentType: "application/pdf", upsert: false });
    if (upload.error)
      throw new StudioError("The report could not be stored. Your draft is saved. Try again.", 503);
    if (hash(await readStored(path)) !== digest)
      throw new StudioError("The saved copy could not be verified.", 503);
    const { error } = await db.from("fa_fra_pilot_exports").upsert(
      {
        draft_id: id,
        revision,
        pdf_path: path,
        sha256: digest,
        report_snapshot: {
          reference: {
            storeId: d.source.storeId,
            auditId: d.source.auditId,
            sourceRevision: d.source.revision,
            draftId: id,
            revision,
          },
          storeBefore,
          sourcePdfHash: snapshot.audit.pdf_sha256,
          templateVersion: reportVersion,
          mappingVersion: d.capture.version,
          capture: d.capture,
          review: d.review,
          signedOff: d.signedOff,
          source: d.source,
          manifest: d.source.files.map((f) => ({
            id: f.id,
            role: fileRole(d.capture, f),
            sha256: snapshot.evidence.find((row) => row.id === f.id)?.sha256,
          })),
        },
      },
      { onConflict: "draft_id,revision", ignoreDuplicates: true },
    );
    if (error) throw new StudioError("Could not save the PDF record. Please retry.", 503);
    // A simultaneous request may have won the unique revision. Only serve
    // the immutable copy that actually won, including after a client retry.
    pdf = await existingPdf(d, revision);
    if (!pdf) throw new StudioError("The PDF is still being saved. Try again.", 503);
    if (pdf.path !== path) await bucket.remove([path]);
  }
  const latest = await storedDraft(id);
  if (latest.draft.revision !== revision) throw stale();
  const signed = await bucket.createSignedUrl(pdf.path, 180);
  if (!signed.data || signed.error)
    throw new StudioError("The saved PDF could not be opened. Try again.", 503);
  return { url: signed.data.signedUrl, hash: pdf.hash, revision };
}
