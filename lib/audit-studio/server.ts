import { toStoredInterviewDocument, fromStoredInterviewDocument, withCurrentInterviewScoring } from "./staff-interviews";
import "server-only";
import { planningToday } from "@/lib/route-planning-round";
import { nextStoreOnRun } from "./workspace";
import { shouldHideStore } from "@/lib/store-normalization";
import { loadAuditRevisitFollowUps } from "@/lib/audit/revisit-follow-up-server";
import { hasOutstandingBooking, requiresAuditRevisit } from "@/lib/route-planning-store-eligibility";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isStudioRole, studioEnabled, visitFraEnabled } from "./config";
import {
  TEMPLATE,
  STUDIO_BUCKET,
  MAX_FILE_BYTES,
  MAX_EVIDENCE,
  MAX_QUESTION_EVIDENCE,
  SITE_EVIDENCE_IDS,
  emptyDocument,
} from "./template";
import { validateDocument } from "./validation";
import { emptyCapture, referencedFiles, remapCapture } from "../fra-pilot/capture";
import { completionIssues, scoreAudit } from "./scoring";
import type {
  AuditBundle,
  AuditRecord,
  Evidence,
  StoreOption,
  StudioTemplate,
} from "./types";

export class StudioError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const uuid = z.string().uuid();
const db = () => createAdminSupabaseClient();
function checked<T>(data: T, error: { message: string } | null): T {
  if (error)
    throw new StudioError(
      "Audit storage is unavailable. Your device draft is retained.",
      503,
    );
  return data;
}
export async function requireStudioUser() {
  if (!studioEnabled()) throw new StudioError("Audit Studio is disabled.", 404);
  const client = createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user)
    throw new StudioError(
      "Sign in again to synchronise. Your device draft is retained.",
      401,
    );
  const { data: profile } = await client
    .from("fa_profiles")
    .select("role,account_status,full_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.account_status !== "active" || !isStudioRole(profile.role))
    throw new StudioError("You need an active Operations or Admin account to use Audit Studio.", 403);
  return { id: user.id, name: profile.full_name || user.email || "Auditor" };
}
export async function bundle(id: string): Promise<AuditBundle> {
  uuid.parse(id);
  const client = db();
  const { data, error } = await client
    .from("fa_audit_studio_audits")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  checked(data, error);
  if (!data) throw new StudioError("Test audit not found.", 404);
  const archived = await client.from("fa_audit_studio_archive").select("audit_id").eq("audit_id", id).maybeSingle();
  checked(archived.data, archived.error);
  if (archived.data) throw new StudioError("This audit has been cancelled or archived.", 410);
  const [t, e] = await Promise.all([
    client
      .from("fa_audit_studio_templates")
      .select("definition")
      .eq("version", data.template_version)
      .single(),
    client
      .from("fa_audit_studio_evidence")
      .select("*")
      .eq("audit_id", id)
      .order("created_at"),
  ]);
  checked(t.data, t.error);
  checked(e.data, e.error);
  const [publication, history] = await Promise.all([
    client
      .from("fa_audit_studio_publications")
      .select("audit_year,audit_number,published_at,pdf_path,completed_planned_date")
      .eq("audit_id", id)
      .maybeSingle(),
    client.from("fa_store_audit_history").select("id,kind,audit_year,audit_number,visit_date,pdf_path,percentage").eq("store_id",data.store_id).order("visit_date",{ascending:false}).limit(100),
  ]);
  // During rolling deployment the optional history migration can follow the app.
  if(publication.error && publication.error.code !== "PGRST205" && publication.error.code !== "42P01") checked(null,publication.error);
  if(history.error && history.error.code !== "PGRST205" && history.error.code !== "42P01") checked(null,history.error);
  const document=fromStoredInterviewDocument(data.document);
  const capture=document.fraCapture;
  if(data.status==="draft"&&data.parent_id&&capture&&referencedFiles(capture).some(id=>!document.evidence.some(ref=>ref.id===id))){
    const parent=await client.from("fa_audit_studio_audits").select("refs:document->evidence")
      .eq("id",data.parent_id).eq("store_id",data.store_id).eq("status","completed").single();
    checked(parent.data,parent.error);
    const refs=parent.data?.refs as unknown as typeof document.evidence;
    const ids=new Map(document.evidence.map(ref=>[ref.id,ref.id]));
    if(refs?.length===document.evidence.length)refs.forEach((ref,i)=>{
      const next=document.evidence[i];
      if(next.questionId===ref.questionId&&next.caption===ref.caption&&next.location===ref.location)ids.set(ref.id,next.id);
    });
    document.fraCapture=remapCapture(capture,ids);
  }
  return {
    publication: publication.data || null, history: history.data || [],
    audit: { ...data, document: data.status === "draft" ? withCurrentInterviewScoring(document) : document } as AuditRecord,
    template: t.data!.definition as StudioTemplate,
    evidence: (e.data || []).map((row) => ({
      ...row,
      questionId: row.question_id,
      caption: "",
      location: "",
    })) as Evidence[],
  };
}
async function studioStores(userId: string): Promise<StoreOption[]> {
  const stores = await db()
    .from("fa_stores")
    .select(`id,store_name,store_code,region,address_line_1,city,postcode,
        compliance_audit_2_planned_date,compliance_audit_2_assigned_manager_user_id,route_sequence,
        compliance_audit_1_date,compliance_audit_1_overall_pct,compliance_audit_1_pdf_path,
        compliance_audit_2_date,compliance_audit_2_overall_pct,compliance_audit_2_pdf_path,
        compliance_audit_3_date,compliance_audit_3_overall_pct,compliance_audit_3_pdf_path`)
    .eq("is_active", true)
    .order("store_name");
  checked(stores.data, stores.error);
  const visible = (stores.data || []).filter(s => !shouldHideStore(s));
  // Only a failed audit on or after the booked date can need extra evidence
  // to decide if the booking has been fulfilled. Use Route Planning's rule.
  const followUps = await loadAuditRevisitFollowUps(visible.filter(s =>
    s.compliance_audit_2_planned_date && s.compliance_audit_2_date && s.compliance_audit_2_date >= s.compliance_audit_2_planned_date &&
    requiresAuditRevisit(s)
  ));
  return visible.map((s) => ({
    id: s.id,
    store_name: s.store_name,
    store_code: s.store_code || "",
    region: s.region,
    ...(hasOutstandingBooking({ ...s, audit_revisit_follow_up: followUps[s.id] }) ? {
      plannedDate: s.compliance_audit_2_planned_date,
      routeSequence: s.route_sequence,
      assignedToYou: s.compliance_audit_2_assigned_manager_user_id === userId,
    } : {}),
    address: [s.address_line_1, s.city, s.postcode]
      .filter(Boolean)
      .join(", "),
  }));
}

export async function bootstrap(user: { id: string; name: string }) {
  const client = db();
  const [stores, audits, template, archived] = await Promise.all([
    studioStores(user.id),
    client
      .from("fa_audit_studio_audits")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(500),
    client
      .from("fa_audit_studio_templates")
      .select("definition")
      .eq("version", TEMPLATE.version)
      .single(),
    client.from("fa_audit_studio_archive").select("audit_id"),
  ]);
  checked(archived.data, archived.error);
  checked(audits.data, audits.error);
  checked(template.data, template.error);
  return {
    user,
    archivedAuditIds: (archived.data || []).map(a => a.audit_id),
    stores,
    audits: (audits.data || []).map(a => ({ ...a, document: a.status === "draft" ? withCurrentInterviewScoring(fromStoredInterviewDocument(a.document)) : fromStoredInterviewDocument(a.document) })),
    template: template.data!.definition,
  };
}
// The FRA snapshot is frozen before publication. Use the live receipt and
// route for both the button label and the check at the time of the tap.
async function remainingRun(completedId: string, userId: string) {
  const [source, stores] = await Promise.all([bundle(completedId), studioStores(userId)]);
  return { stores, next: nextStoreOnRun(source, stores, userId) };
}

function stopLabel(next?: StoreOption) {
  return next ? { id: next.id, store_name: next.store_name } : null;
}

export async function previewNextStore(completedId: string, userId: string) {
  return stopLabel((await remainingRun(completedId, userId)).next);
}

export async function openNextStore(
  completedId: string,
  value: unknown,
  user: { id: string; name: string },
) {
  const { storeId, linkOnly } = z.object({ storeId: uuid, linkOnly: z.boolean().optional() }).strict().parse(value);
  const { stores, next } = await remainingRun(completedId, user.id);
  // A run can be edited while the PDF is open. Never silently substitute
  // a different stop for the one named on the button.
  if (!next || next.id !== storeId)
    return linkOnly ? { auditId: null, next: stopLabel(next) } : { stores, visit: null };

  // Look beyond the library's recent reports and exclude cancelled drafts.
  const draft = await db()
    .from("fa_audit_studio_audits")
    .select("id,fa_audit_studio_archive(audit_id)")
    .eq("store_id", next.id)
    .eq("planned_visit_date", next.plannedDate)
    .eq("planned_manager_id", user.id)
    .eq("status", "draft")
    .is("parent_id", null)
    .is("fa_audit_studio_archive", "null")
    .contains("document", { purpose: "store" })
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  checked(draft.data, draft.error);
  // The FRA opens the editor by URL, so avoid transferring a complete visit twice.
  if (draft.data) return linkOnly ? { auditId: draft.data.id } : { stores, visit: await bundle(draft.data.id) };

  if (!next.address?.trim())
    throw new StudioError("This store needs an address. Open the visit in Audit Studio to add it.");
  const today = planningToday();
  const visit = await createAudit({
    id: randomUUID(),
    storeId: next.id,
    purpose: "store",
    plannedDate: next.plannedDate,
    visitDate: next.plannedDate < today ? today : next.plannedDate,
    address: next.address,
    auditor: user.name,
  }, user, true);
  return linkOnly ? { auditId: visit.audit.id } : { stores, visit };
}

export async function createAudit(
  value: unknown,
  user: { id: string; name: string },
  continuingRun = false,
) {
  const input = z
    .object({
      id: uuid,
      storeId: uuid,
      purpose: z.enum(["store", "practice"]).default("practice"),
      plannedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      auditor: z.string().trim().min(1).max(200),
      address: z.string().trim().min(1).max(2000),
    })
    .strict()
    .parse(value);
  const client = db();
  const existing = await client
    .from("fa_audit_studio_audits")
    .select("id,created_by,store_id")
    .eq("id", input.id)
    .maybeSingle();
  if (existing.data) {
    if (
      existing.data.created_by !== user.id ||
      existing.data.store_id !== input.storeId
    )
      throw new StudioError("This audit identifier is already in use.", 409);
    return bundle(input.id);
  }
  const { data: store, error } = await client
    .from("fa_stores")
    .select(`id,store_name,store_code,address_line_1,city,postcode,is_active,
      compliance_audit_2_planned_date,compliance_audit_2_assigned_manager_user_id`)
    .eq("id", input.storeId)
    .single();
  checked(store, error);
  if (!store?.is_active || shouldHideStore(store))
    throw new StudioError("Choose an active Footasylum store.");
  // Older clients only send the visit date. Never infer a different booking
  // from a later edit to that date or accept an assignee from the browser.
  const planned = store.compliance_audit_2_planned_date;
  if (continuingRun && store.compliance_audit_2_assigned_manager_user_id !== user.id)
    throw new StudioError("This visit has been reassigned. Check your route in Audit Studio.", 409);
  if (input.purpose === "store" && input.plannedDate && input.plannedDate !== planned)
    throw new StudioError("This visit has been moved or completed. Reload Audit Studio to see the latest plan.", 409);
  const booked =
    input.purpose === "store" && planned &&
    (input.plannedDate === planned || (input.plannedDate === undefined && input.visitDate === planned));
  const document = validateDocument(
    withCurrentInterviewScoring(emptyDocument({
      storeName: store.store_name,
      storeCode: store.store_code || "",
      address: input.address,
      auditor: input.auditor,
      visitDate: input.visitDate,
    })),
    TEMPLATE,
  );
  document.purpose = input.purpose;
  if (document.purpose === "store" && visitFraEnabled()) document.fraCapture = emptyCapture();
  const result = await client.from("fa_audit_studio_audits").insert({
    id: input.id,
    store_id: input.storeId,
    template_version: TEMPLATE.version,
    created_by: user.id,
    planned_visit_date: booked ? planned : null,
    planned_manager_id: booked ? store.compliance_audit_2_assigned_manager_user_id : null,
    document,
    result: scoreAudit(TEMPLATE, document),
  });
  checked(result.data, result.error);
  return bundle(input.id);
}
export async function saveAudit(id: string, value: unknown) {
  const input = z
    .object({
      revision: z.number().int().nonnegative(),
      operationId: uuid,
      document: z.unknown(),
    })
    .strict()
    .parse(value);
  const b = await bundle(id);
  const document = withCurrentInterviewScoring(validateDocument(input.document, b.template));
  document.purpose = b.audit.document.purpose || "practice";
  // The final save also upgrades visits started before the FRA rollout.
  // A stale client cannot opt a practice visit in or erase earlier fire notes.
  if (document.purpose === "store" && (visitFraEnabled() || b.audit.document.fraCapture)) {
    const prior=b.audit.document.fraCapture;
    if (!document.fraCapture) {
      const ids=new Map(document.evidence.map(file=>[file.id,file.id]));
      document.fraCapture=prior ? remapCapture(prior,ids) : emptyCapture();
    }
  } else delete document.fraCapture;
  if(document.previousActionReviews?.length) {
    const {previousStoreActions} = await import("./store-records");
    const available = await previousStoreActions(id);
    const seen = new Set<string>();
    document.previousActionReviews = document.previousActionReviews.map(review => {
      if(seen.has(review.id)) throw new StudioError("A previous action is listed twice.");
      seen.add(review.id);
      const linked = available.find(a=>a.id===review.id) || b.audit.document.previousActionReviews?.find(a=>a.id===review.id);
      if(!linked) throw new StudioError("This previous action is not linked to the selected store.");
      return {...linked,outcome:review.outcome,note:review.note};
    });
  }
  for (const ref of document.evidence) {
    const row = b.evidence.find((e) => e.id === ref.id);
    if (!row || row.questionId !== ref.questionId || row.status !== "ready")
      throw new StudioError("Synchronise all evidence before saving online.");
  }
  const { error } = await db().rpc("fa_audit_studio_save", {
    p_id: id,
    p_revision: input.revision,
    p_operation: input.operationId,
    p_document: toStoredInterviewDocument(document, b.template),
    p_result: scoreAudit(b.template, document),
  });
  if (error?.message.includes("REVISION_CONFLICT"))
    throw new StudioError(
      "This audit changed on another device. Review both versions before continuing.",
      409,
    );
  if (error?.message.includes("read-only"))
    throw new StudioError("This audit is read-only.", 409);
  checked(null, error);
  return bundle(id);
}
const allowedTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
] as const;
export async function reserveEvidence(id: string, value: unknown) {
  const input = z
    .object({
      id: uuid,
      questionId: z.string(),
      name: z.string().min(1).max(255),
      type: z.enum(allowedTypes),
      size: z.number().int().positive().max(MAX_FILE_BYTES),
      questionEvidenceIds: z.array(uuid).min(1).max(MAX_QUESTION_EVIDENCE),
    })
    .strict()
    .parse(value);
  if (
    !input.questionEvidenceIds.includes(input.id) ||
    new Set(input.questionEvidenceIds).size !== input.questionEvidenceIds.length
  )
    throw new StudioError("Check the attachment list for this question.");
  const b = await bundle(id);
  if (b.audit.status !== "draft")
    throw new StudioError(
      "Evidence cannot be added to a completed audit.",
      409,
    );
  const ids = new Set(
    b.template.sections.flatMap((s) => s.checks.map((q) => q.id)),
  );
  if (!ids.has(input.questionId) && !SITE_EVIDENCE_IDS.has(input.questionId))
    throw new StudioError("Unknown question.");
  const found = b.evidence.find((e) => e.id === input.id);
  if (found) {
    if (
      found.questionId !== input.questionId ||
      found.file_size !== input.size ||
      found.file_type !== input.type
    )
      throw new StudioError("Evidence identifier conflict.", 409);
    return { ...found, existing: true };
  }
  if (b.evidence.length >= MAX_EVIDENCE)
    throw new StudioError(
      `This audit has reached its ${MAX_EVIDENCE}-attachment limit.`,
    );
  const source_path = `${id}/${input.id}/original`;
  const { data, error } = await db()
    .from("fa_audit_studio_evidence")
    .insert({
      id: input.id,
      audit_id: id,
      question_id: input.questionId,
      file_name: input.name,
      file_type: input.type,
      file_size: input.size,
      source_path,
    })
    .select("*")
    .single();
  checked(data, error);
  return { ...data, questionId: input.questionId, existing: false };
}
export async function readStored(path: string) {
  const { data, error } = await db().storage.from(STUDIO_BUCKET).download(path);
  if (error || !data)
    throw new StudioError(
      "A stored attachment is missing or unreadable. Restore it before completing the audit.",
      422,
    );
  return Buffer.from(await data.arrayBuffer());
}
export async function confirmEvidence(id: string, evidenceId: string) {
  uuid.parse(evidenceId);
  const b = await bundle(id),
    e = b.evidence.find((e) => e.id === evidenceId);
  if (!e) throw new StudioError("Evidence not found.", 404);
  if (e.status === "ready") return e;
  if (b.audit.status !== "draft")
    throw new StudioError("This audit is read-only.", 409);
  const bytes = await readStored(e.source_path);
  if (bytes.length !== e.file_size)
    throw new StudioError(
      "The uploaded file size does not match. Retry the upload.",
      422,
    );
  let renderPath = e.source_path;
  if (e.file_type === "application/pdf") {
    if (bytes.subarray(0, 5).toString() !== "%PDF-")
      throw new StudioError("This file is not a readable PDF.", 422);
    try {
      const pdf = await PDFDocument.load(bytes);
      if (!pdf.getPageCount()) throw new Error("Empty PDF");
    } catch {
      throw new StudioError(
        "The PDF is damaged or password-protected. Upload an unlocked PDF.",
        422,
      );
    }
  } else {
    let image: Buffer;
    try {
      image = await sharp(bytes, {
        limitInputPixels: 60000000,
        failOn: "error",
      })
        .rotate()
        .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 85 })
        .toBuffer();
    } catch {
      throw new StudioError(
        "This image cannot be read. Keep the original and attach a JPEG or PNG copy.",
        422,
      );
    }
    renderPath = `${id}/${e.id}/report.jpg`;
    const upload = await db()
      .storage.from(STUDIO_BUCKET)
      .upload(renderPath, image, { contentType: "image/jpeg", upsert: true });
    checked(upload.data, upload.error);
  }
  const { error } = await db()
    .from("fa_audit_studio_evidence")
    .update({
      status: "ready",
      render_path: renderPath,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    })
    .eq("id", e.id)
    .eq("status", "pending");
  checked(null, error);
  return (await bundle(id)).evidence.find((row) => row.id === e.id)!;
}
export async function completeAudit(id: string, value: unknown) {
  const input = z
    .object({ revision: z.number().int().nonnegative() })
    .strict()
    .parse(value);
  let b = await bundle(id);
  if (b.audit.status === "completed") return b;
  const document = validateDocument(b.audit.document, b.template),
    issues = completionIssues(b.template, document);
  if (issues.length)
    throw new StudioError(
      issues
        .slice(0, 8)
        .map((i) => `${i.questionId}: ${i.message}`)
        .join("\n"),
      422,
    );
  for (const ref of document.evidence)
    if (
      !b.evidence.some(
        (e) =>
          e.id === ref.id &&
          e.questionId === ref.questionId &&
          e.status === "ready",
      )
    )
      throw new StudioError(
        "Some evidence has not finished synchronising.",
        422,
      );
  // Persist the same derived answers in the response/finding indexes before
  // freezing, including older drafts upgraded to interview-derived scoring.
  if (b.audit.status === "draft") {
    b = await saveAudit(id, { revision: input.revision, operationId: randomUUID(), document });
    if (b.audit.revision !== input.revision + 1 || b.audit.status !== "draft")
      throw new StudioError("This audit changed. Synchronise and review it before completing.", 409);
    input.revision = b.audit.revision;
  }
  // An expired rendering lease can be retried; its old worker cannot commit another report.
  const client = db(),
    token = randomUUID();
  if (
    b.audit.status === "finalizing" &&
    Date.now() - Date.parse(b.audit.updated_at) < 5 * 60 * 1000
  )
    throw new StudioError(
      "The report is already being prepared. Please wait.",
      409,
    );
  const { data: locked, error } = await client
    .from("fa_audit_studio_audits")
    .update({
      status: "finalizing",
      document: toStoredInterviewDocument(document, b.template),
      finalize_token: token,
      updated_at: new Date().toISOString(),
      report_error: null,
    })
    .eq("id", id)
    .eq("revision", input.revision)
    .eq("status", b.audit.status)
    .eq("updated_at", b.audit.updated_at)
    .select("id")
    .maybeSingle();
  checked(locked, error);
  if (!locked)
    throw new StudioError(
      "This audit changed. Synchronise and review it before completing.",
      409,
    );
  try {
    const { generateReport } = await import("./report");
    b = {
      ...b,
      audit: { ...b.audit, result: scoreAudit(b.template, document) },
    };
    const pdf = await generateReport(b, readStored);
    const path = `${id}/reports/${token}.pdf`,
      hash = createHash("sha256").update(pdf).digest("hex");
    const upload = await client.storage
      .from(STUDIO_BUCKET)
      .upload(path, pdf, { contentType: "application/pdf", upsert: false });
    checked(upload.data, upload.error);
    const finish = await client
      .from("fa_audit_studio_audits")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        pdf_path: path,
        pdf_sha256: hash,
        result: b.audit.result,
        finalize_token: null,
        revision: input.revision + 1,
      })
      .eq("id", id)
      .eq("finalize_token", token)
      .select("id")
      .maybeSingle();
    checked(finish.data, finish.error);
    if (!finish.data)
      throw new StudioError(
        "The completion lease expired. Retry after refreshing.",
        409,
      );
    return bundle(id);
  } catch (error) {
    await client
      .from("fa_audit_studio_audits")
      .update({
        status: "draft",
        finalize_token: null,
        report_error:
          "PDF generation failed. Evidence and answers are retained; retry completion.",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("finalize_token", token);
    console.error("[audit-studio] PDF generation failed", {
      auditId: id,
      code: error instanceof StudioError ? error.status : 500,
    });
    throw error;
  }
}
export async function reviseAudit(
  id: string,
  value: unknown,
  user: { id: string },
) {
  uuid.parse(id);
  const input = z.object({ id: uuid }).strict().parse(value);
  const { error } = await db().rpc("fa_audit_studio_revise", {
    p_parent: id,
    p_id: input.id,
    p_user: user.id,
  });
  checked(null, error);
  return bundle(input.id);
}

export async function cancelAudit(id: string, value: unknown, user: { id: string }) {
  uuid.parse(id);
  const input = z.object({ revision: z.number().int().nonnegative() }).strict().parse(value);
  const { error } = await db().rpc("fa_cancel_studio_audit", {
    p_audit: id, p_revision: input.revision, p_user: user.id,
  });
  if (error?.message.includes("REVISION_CONFLICT"))
    throw new StudioError("This audit changed on another device. Refresh before cancelling it.", 409);
  if (error?.message.includes("Only unfinished"))
    throw new StudioError("Only unfinished drafts can be cancelled. Completed reports are retained.", 409);
  checked(null, error);
  return { cancelled: true };
}
