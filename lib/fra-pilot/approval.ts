import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { STUDIO_BUCKET } from "@/lib/audit-studio/template";
import { FRA_RISK_MATRIX } from "@/lib/fra/risk-rating";
import type { FraSignOff } from "./capture";
import { signReviewPdf } from "./signature";
import sharp from "sharp";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { readStored, StudioError } from "@/lib/audit-studio/server";
import { revisionSchema, stale, storedDraft } from "./server";
import { reviewIssues, type FraDraft } from "./model";
import type { SignOff } from "@/lib/audit-studio/types";

export const reportVersion = "fra-visit-2027-v2";
export const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const approval = z
  .object({
    revision: revisionSchema,
    confirmed: z.literal(true),
    issue: z.literal(true),
    hash: z.string().regex(/^[0-9a-f]{64}$/),
    signature: z
      .string()
      .max(400000)
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/),
  })
  .strict();

export async function existingPdf(d: FraDraft, revision: number) {
  const { data, error } = await createAdminSupabaseClient()
    .from("fa_fra_pilot_exports")
    .select(
      "pdf_path,sha256,reference:report_snapshot->reference,version:report_snapshot->>templateVersion,storeBefore:report_snapshot->storeBefore",
    )
    .eq("draft_id", d.id)
    .eq("revision", revision)
    .maybeSingle();
  if (error) throw new StudioError("Could not check saved copies. Try again.", 503);
  if (!data) return null;
  const ref = data.reference;
  if (
    !ref ||
    typeof ref !== "object" ||
    Array.isArray(ref) ||
    !data.pdf_path.startsWith("fra-pilot/" + d.id + "/" + revision + "-") ||
    ref.storeId !== d.source.storeId ||
    ref.auditId !== d.source.auditId ||
    ref.sourceRevision !== d.source.revision ||
    ref.draftId !== d.id ||
    ref.revision !== revision
  )
    throw new StudioError("The report does not match this visit. Check the source audit.", 409);
  const bytes = await readStored(data.pdf_path);
  if (hash(bytes) !== data.sha256)
    throw new StudioError("The saved PDF changed. This copy cannot be used.", 409);
  if (d.signedOff?.issued && revision === d.revision && data.sha256 !== d.signedOff.issued.sha256)
    throw new StudioError("The signed assessment could not be verified.", 409);
  const previous = z
    .object({ date: z.string().nullable(), path: z.string().nullable() })
    .safeParse(data.storeBefore);
  return {
    bytes,
    path: data.pdf_path as string,
    hash: data.sha256 as string,
    version: data.version,
    storeBefore: previous.success ? previous.data : null,
  };
}

export async function checkSignature(signature: string, visit: SignOff) {
  if (signature === visit.auditorSignature || signature === visit.representativeSignature)
    throw new StudioError("Please sign this assessment separately from the H&S visit.", 422);
  const png = Buffer.from(signature.split(",")[1], "base64");
  try {
    const image = sharp(png, { limitInputPixels: 600 * 180, failOn: "error" });
    const meta = await image.metadata();
    if (meta.format !== "png" || meta.width !== 600 || meta.height !== 180) throw new Error();
    const data = await image.flatten({ background: "#ffffff" }).greyscale().raw().toBuffer();
    if (data.filter((n) => n < 185).length < 25) throw new Error();
  } catch {
    throw new StudioError("Please draw a clear signature before signing.", 422);
  }
}

export async function signReview(id: string, value: unknown, user: { id: string }) {
  const input = approval.parse(value);
  const { draft, snapshot } = await storedDraft(id);
  // A successful request may lose its response on a phone. Retrying the
  // exact acknowledgement must not publish a second report.
  const matches = (d: FraDraft) =>
    d.signedOff?.issued &&
    d.signedOff.by === user.id &&
    d.signedOff.pdfRevision === input.revision &&
    d.signedOff.sha256 === input.hash &&
    d.signedOff.signature === input.signature;
  if (matches(draft)) return { signedOff: draft.signedOff!, revision: draft.revision };
  if (draft.signedOff || draft.revision !== input.revision) throw stale();
  const issue = reviewIssues(draft)[0];
  if (issue) throw new StudioError(issue.message, 422);
  await checkSignature(input.signature, snapshot.audit.document.signOff);
  const pdf = await existingPdf(draft, input.revision);
  if (!pdf || pdf.hash !== input.hash || pdf.version !== reportVersion)
    throw new StudioError("Reopen this assessment and check the latest PDF before signing.", 409);
  const { likelihood, consequence } = draft.review;
  if (!likelihood || !consequence) throw new StudioError("Complete the risk rating before signing.", 422);
  const signedOff = {
    at: new Date().toISOString(),
    by: user.id,
    name: draft.review.assessor.trim(),
    pdfRevision: input.revision,
    sha256: pdf.hash,
    signature: input.signature,
  };
  const bytes = await signReviewPdf(pdf.bytes, signedOff);
  const digest = hash(bytes);
  const file = randomUUID();
  const privatePath = `fra-pilot/${id}/${draft.revision + 1}-${file}.pdf`;
  const storePath = `store/${draft.source.storeId}/fra-studio-${id}-${file}.pdf`;
  const issued: FraSignOff = {
    ...signedOff,
    issued: { storePath, sha256: digest, rating: FRA_RISK_MATRIX[likelihood][consequence] },
  };
  const db = createAdminSupabaseClient();
  const copies = [
    { bucket: db.storage.from(STUDIO_BUCKET), path: privatePath },
    { bucket: db.storage.from("fa-attachments"), path: storePath },
  ];
  // These paths are unique to this attempt. Never remove a previous FRA.
  const discard = () => Promise.allSettled(copies.map(({ bucket, path }) => bucket.remove([path])));
  const stored = await Promise.allSettled(
    copies.map(async ({ bucket, path }) => {
      const upload = await bucket.upload(path, bytes, { contentType: "application/pdf", upsert: false });
      if (upload.error) throw upload.error;
      const download = await bucket.download(path);
      if (!download.data || download.error || hash(Buffer.from(await download.data.arrayBuffer())) !== digest)
        throw new Error("Signed PDF verification failed.");
    }),
  );
  if (stored.some((r) => r.status === "rejected")) {
    await discard();
    throw new StudioError("The signed PDF could not be saved. The tracker is unchanged. Try again.", 503);
  }

  const { error } = await db.rpc("fa_issue_studio_fra", {
    p_draft: id,
    p_revision: draft.revision,
    p_actor: user.id,
    p_file: file,
    p_signed: issued,
  });
  let result = { signedOff: issued, revision: draft.revision + 1 };
  if (error) {
    // SQL errors roll back both records. A transport error can occur *after*
    // commit, so read back the signed revision before deciding what to remove.
    const latest = await storedDraft(id).catch(() => null);
    const confirmed = latest?.draft.signedOff;
    const rejected = /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(error.code);
    if (confirmed?.issued?.storePath !== storePath && (confirmed?.issued || rejected)) await discard();
    if (latest && matches(latest.draft)) {
      result = { signedOff: latest.draft.signedOff!, revision: latest.draft.revision };
    } else {
      if (error.message.includes("Newer FRA already recorded"))
        throw new StudioError(
          "The store already has a more recent FRA. Check the assessment date before signing.",
          422,
        );
      if (error.message.includes("Store FRA changed"))
        throw new StudioError(
          "The store’s FRA changed after your preview. Reload and review the latest copy.",
          409,
        );
      if (error.message.includes("FRA draft changed")) throw stale();
      if (error.message.includes("FRA source unavailable"))
        throw new StudioError("The original visit or store is no longer available.", 409);
      throw new StudioError(
        "We could not confirm the tracker update. Reopen this assessment to check its status.",
        503,
      );
    }
  }
  for (const path of [
    "/audit-studio",
    "/audit-studio/fra-pilot",
    "/fire-risk-assessment",
    "/dashboard",
    "/stores",
    "/stores/" + draft.source.storeId,
  ])
    revalidatePath(path);
  return result;
}
