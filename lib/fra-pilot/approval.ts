import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { readStored, StudioError } from "@/lib/audit-studio/server";
import { revisionSchema, stale, storedDraft, writeRevision } from "./server";
import { reviewIssues, type FraDraft } from "./model";
import type { SignOff } from "@/lib/audit-studio/types";

export const reportVersion = "fra-visit-2027-v1";
export const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const approval = z
  .object({
    revision: revisionSchema,
    confirmed: z.literal(true),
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
    .select("pdf_path,sha256,reference:report_snapshot->reference")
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
  return { bytes, path: data.pdf_path as string, hash: data.sha256 as string };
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
  if (draft.signedOff || draft.revision !== input.revision) throw stale();
  const issue = reviewIssues(draft)[0];
  if (issue) throw new StudioError(issue.message, 422);
  await checkSignature(input.signature, snapshot.audit.document.signOff);
  const pdf = await existingPdf(draft, input.revision);
  if (!pdf || pdf.hash !== input.hash) throw new StudioError("Open the latest PDF before signing.", 409);
  const signedOff = {
    at: new Date().toISOString(),
    by: user.id,
    name: draft.review.assessor.trim(),
    pdfRevision: input.revision,
    sha256: pdf.hash,
    signature: input.signature,
  };
  const saved = await writeRevision(draft, { capture: draft.capture, review: draft.review, signedOff });
  return { signedOff, revision: saved.revision };
}
