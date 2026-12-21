import "server-only";
import { visitFraEnabled } from "../audit-studio/config";
import { z } from "zod";
import { bundle, studioAdmin, StudioError, uuid } from "@/lib/audit-studio/server";
import { fromStoredInterviewDocument } from "@/lib/audit-studio/staff-interviews";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AuditBundle } from "@/lib/audit-studio/types";
import {
  fraCaptureSchema,
  fraReviewSchema,
  referencedFiles,
  type FraReview,
  type FraSignOff,
} from "./capture";
import { visitSource, sourceReview, type FraDraft } from "./model";

export async function fraAdmin() {
  if (!visitFraEnabled()) throw new StudioError("Fire assessment reviews are disabled.", 404);
  return studioAdmin();
}

const db = createAdminSupabaseClient;
const unavailable = () =>
  new StudioError("The fire assessment could not be opened. Your H&S report is safe. Try again.", 503);
function check(error: unknown) {
  if (error) throw unavailable();
}
const missing = () => new StudioError("No fire assessment is available for this visit.", 404);
export const stale = () =>
  new StudioError("Someone saved a newer version of this assessment. Reopen it to see their changes.", 409);

function eligible(b: AuditBundle) {
  return (
    visitFraEnabled() &&
    b.audit.status === "completed" &&
    b.audit.document.purpose === "store" &&
    b.audit.document.fraCapture?.version === "fra-pilot-v1"
  );
}
export async function ensureDraft(b: AuditBundle) {
  if (!eligible(b)) throw missing();
  const { audit, template } = b;
  const { id, revision, store_id } = audit;
  const client = db();
  const lookup = async () => {
    const existing = await client
      .from("fa_fra_pilot_drafts")
      .select("id,store_id,signed:review->signedOff->>at")
      .eq("source_audit_id", id)
      .eq("source_revision", revision)
      .maybeSingle();
    check(existing.error);
    if (existing.data?.store_id && existing.data.store_id !== store_id) throw missing();
    return existing.data;
  };
  // The database trigger normally committed the draft with the H&S result.
  // Repair only the exact frozen revision if that insert was deferred.
  let row = await lookup();
  if (!row) {
    const evidence = b.evidence.filter(
      (e) =>
        e.status === "ready" &&
        audit.document.evidence.some((ref) => ref.id === e.id && ref.questionId === e.questionId),
    );
    const insert = await client.from("fa_fra_pilot_drafts").upsert(
      {
        source_audit_id: id,
        source_revision: revision,
        store_id,
        source_snapshot: { audit, template, evidence },
        capture: audit.document.fraCapture,
      },
      { onConflict: "source_audit_id,source_revision", ignoreDuplicates: true },
    );
    check(insert.error);
    row = await lookup();
  }
  if (!row) throw unavailable();
  return { id: row.id as string, signed: !!row.signed };
}
export async function attachDraft(b: AuditBundle): Promise<AuditBundle> {
  if (!eligible(b)) return b;
  try {
    return { ...b, fraDraft: await ensureDraft(b) };
  } catch {
    return { ...b, fraDraft: { error: "The H&S report is complete. Retry preparing the fire assessment." } };
  }
}

export type VisitLink = {
  sourceId: string;
  store: string;
  code: string;
  date: string;
  draftId?: string;
  signed?: string;
};
export async function draftLinks(): Promise<VisitLink[]> {
  const client = db();
  // Do not send unrelated reports or signatures to the list page. A missing
  // row remains visible with a retry button, even if the browser lost the response.
  const { data, error } = await client
    .from("fa_audit_studio_audits")
    .select(
      "id,revision,store_id,site:document->site,fa_fra_pilot_drafts(id,store_id,source_revision,signed:review->signedOff->>at),fa_audit_studio_archive(audit_id)",
    )
    .eq("status", "completed")
    .contains("document", { purpose: "store", fraCapture: { version: "fra-pilot-v1" } })
    .is("fa_audit_studio_archive", "null")
    .order("completed_at", { ascending: false })
    .limit(1000);
  check(error);
  return (data || []).map((row) => {
    const draft = row.fa_fra_pilot_drafts.find(
      (d) => d.source_revision === row.revision && d.store_id === row.store_id,
    );
    const site = row.site as unknown as AuditBundle["audit"]["document"]["site"];
    return {
      sourceId: row.id,
      store: site.storeName,
      code: site.storeCode,
      date: site.visitDate,
      draftId: draft?.id,
      signed: draft?.signed || undefined,
    };
  });
}

type StoredDraft = {
  id: string;
  source_audit_id: string;
  source_revision: number;
  store_id: string;
  source_snapshot: AuditBundle;
  revision: number;
  capture: unknown;
  review: Partial<FraReview> & { signedOff?: FraSignOff };
};
export function draftFromRow(row: StoredDraft) {
  const frozen = row.source_snapshot;
  if (
    !frozen?.audit ||
    !eligible(frozen) ||
    frozen.audit.id !== row.source_audit_id ||
    frozen.audit.store_id !== row.store_id ||
    frozen.audit.revision !== row.source_revision ||
    frozen.template?.version !== frozen.audit.template_version
  )
    throw missing();
  // Triggers store the DB projection. Retry repairs store the application shape.
  const snapshot: AuditBundle = {
    audit: { ...frozen.audit, document: fromStoredInterviewDocument(frozen.audit.document) },
    template: frozen.template,
    evidence: frozen.evidence.map((e: AuditBundle["evidence"][number] & { question_id?: string }) => ({
      ...e,
      questionId: e.question_id || e.questionId,
    })),
  };
  const source = visitSource(snapshot);
  const { signedOff, ...review } = row.review;
  const draft: FraDraft = {
    id: row.id,
    revision: row.revision,
    source,
    capture: fraCaptureSchema.parse(row.capture),
    review: fraReviewSchema.parse({ ...sourceReview(source), ...review }),
    signedOff,
  };
  return { draft, snapshot };
}

export async function storedDraft(id: string) {
  uuid.parse(id);
  const client = db();
  const result = await client.from("fa_fra_pilot_drafts").select("*").eq("id", id).maybeSingle();
  check(result.error);
  if (!result.data) throw missing();
  const row = result.data as StoredDraft;
  const [visit, archive] = await Promise.all([
    client
      .from("fa_audit_studio_audits")
      .select("id")
      .eq("id", row.source_audit_id)
      .eq("store_id", row.store_id)
      .eq("revision", row.source_revision)
      .eq("status", "completed")
      .maybeSingle(),
    client
      .from("fa_audit_studio_archive")
      .select("audit_id")
      .eq("audit_id", row.source_audit_id)
      .maybeSingle(),
  ]);
  check(visit.error || archive.error);
  if (!visit.data || archive.data) throw missing();
  return draftFromRow(row);
}

export async function retryDraft(sourceId: string) {
  return ensureDraft(await bundle(uuid.parse(sourceId)));
}

export const revisionSchema = z.number().int().nonnegative();
const editSchema = z
  .object({ revision: revisionSchema, capture: fraCaptureSchema, review: fraReviewSchema })
  .strict();
export function validateEdit(d: FraDraft, value: unknown) {
  const edit = editSchema.parse(value);
  if (d.signedOff || edit.revision !== d.revision) throw stale();
  const owned = new Set(d.source.files.map((f) => f.id));
  if (referencedFiles(edit.capture).some((id) => !owned.has(id)))
    throw new StudioError("Choose an attachment from this visit.", 422);
  const expected = sourceReview(d.source)
    .actions.map((a) => a.sourceQuestionId)
    .sort();
  const given = edit.review.actions
    .map((a) => a.sourceQuestionId)
    .filter(Boolean)
    .sort();
  if (JSON.stringify(expected) !== JSON.stringify(given))
    throw new StudioError("Keep the link to each original audit action.", 422);
  return edit;
}
export async function writeRevision(
  d: FraDraft,
  changes: Pick<FraDraft, "capture" | "review" | "signedOff">,
) {
  if (d.signedOff) throw stale();
  const result = await db()
    .from("fa_fra_pilot_drafts")
    .update({
      capture: changes.capture,
      review: { ...changes.review, signedOff: changes.signedOff },
      revision: d.revision + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", d.id)
    .eq("store_id", d.source.storeId)
    .eq("revision", d.revision)
    .select("id")
    .maybeSingle();
  check(result.error);
  if (!result.data) throw stale();
  return { ...d, ...changes, revision: d.revision + 1 };
}
export async function saveDraft(id: string, value: unknown) {
  const { draft } = await storedDraft(id);
  const { capture, review } = validateEdit(draft, value);
  return writeRevision(draft, { capture, review });
}
