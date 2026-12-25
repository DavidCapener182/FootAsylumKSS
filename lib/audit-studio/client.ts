"use client";
import { Upload } from "tus-js-client";
import { createClient } from "@/lib/supabase/client";
import { STUDIO_BUCKET } from "./template";
import { getFiles, markFileSynced } from "./device-store";
import type { AuditBundle, DeviceDraft, Evidence } from "./types";
import type { FileUpload } from "./upload-status";
import { makePreview } from "./preview";
import { api, ApiError } from "./requests";
export { api, ApiError, studioError } from "./requests";

/** Cache evidence from an existing audit without rewriting newer local answers. */
export async function cacheStoredEvidence(draft: DeviceDraft) {
  const files = await getFiles(draft.userId, draft.bundle.audit.id, draft.document.evidence);
  const known = new Set(files.map((f) => f.id));
  const needed = draft.bundle.evidence.filter(
    (e) =>
      e.status === "ready" &&
      !known.has(e.id) &&
      draft.document.evidence.some((ref) => ref.id === e.id),
  );
  let cursor = 0;
  const worker = async () => {
    while (cursor < needed.length) {
      const e = needed[cursor++];
      const response = await fetch(
        `/api/audit-studio/audits/${draft.bundle.audit.id}/evidence/${e.id}?original`,
        { credentials: "same-origin", cache: "no-store" },
      );
      if (!response.ok)
        throw new Error(
          "Some saved evidence could not be downloaded for offline use. Reconnect and retry preparation.",
        );
      const file = await response.blob();
      if (file.size !== e.file_size)
        throw new Error(
          "An offline attachment download was incomplete. Retry preparation.",
        );
      let preview = await makePreview(file);
      if (!preview && e.file_type.startsWith("image/")) {
        const rendered = await fetch(
          `/api/audit-studio/audits/${draft.bundle.audit.id}/evidence/${e.id}`,
          { credentials: "same-origin", cache: "no-store" },
        );
        if (!rendered.ok)
          throw new Error("A photo preview could not be prepared offline.");
        preview = await makePreview(await rendered.blob());
      }
      await markFileSynced({
        id: e.id,
        auditId: draft.bundle.audit.id,
        userId: draft.userId,
        file,
        preview,
        name: e.file_name,
        type: e.file_type,
        synced: true,
      });
    }
  };
  const results = await Promise.allSettled([worker(), worker()]);
  for (const result of results)
    if (result.status === "rejected") throw result.reason;
  return getFiles(draft.userId, draft.bundle.audit.id, draft.document.evidence);
}
export async function syncDraft(
  draft: DeviceDraft,
  onProgress?: (done: number, total: number, update?: FileUpload) => void,
  shouldContinue: () => boolean = () => true,
): Promise<AuditBundle> {
  const assertActive = () => {
    if (!shouldContinue())
      throw new Error(
        "This editor was closed; remaining work stays on the device.",
      );
  };
  assertActive();
  const current = await api<AuditBundle>(`audits/${draft.bundle.audit.id}`);
  assertActive();
  // Do this before uploading: stale devices must not consume evidence reservations silently.
  if (current.audit.revision !== draft.baseRevision) {
    // Stable operation IDs make a lost successful response safely retryable.
    return api<AuditBundle>(`audits/${draft.bundle.audit.id}`, "PUT", {
      revision: draft.baseRevision,
      operationId: draft.operationId,
      document: draft.document,
    });
  }
  if (current.audit.status === "completed")
    throw new ApiError(
      "This audit was completed on another device. Review the saved report.",
      409,
    );
  const files = await getFiles(draft.userId, draft.bundle.audit.id, draft.document.evidence);
  const pending = files.filter(
    (f) => !f.synced && draft.document.evidence.some((e) => e.id === f.id),
  );
  let done = 0;
  onProgress?.(0, pending.length);
  const uploadOne = async (file: (typeof pending)[number]) => {
    assertActive();
    onProgress?.(done, pending.length, { id: file.id, state: "uploading" });
    const ref = draft.document.evidence.find((e) => e.id === file.id)!;
    const reservation = await api<Evidence & { existing?: boolean }>(
      `audits/${draft.bundle.audit.id}/evidence`,
      "POST",
      {
        id: file.id,
        questionId: ref.questionId,
        name: file.name,
        type: file.type,
        size: file.file.size,
        questionEvidenceIds: draft.document.evidence
          .filter((e) => e.questionId === ref.questionId)
          .map((e) => e.id),
      },
    );
    // An HTTP success alone can't confirm this file (e.g. an expired session).
    const matches = (row: Evidence) => row?.id === file.id && row.audit_id === draft.bundle.audit.id;
    const unconfirmed = () => new ApiError("Couldn't confirm the attachment. Retry sync from this device.", 503);
    if (!matches(reservation)) throw unconfirmed();
    if (reservation.status !== "ready") {
      if (reservation.status !== "pending") throw unconfirmed();
      const confirm = async () => {
        const saved = await api<Evidence>(`audits/${draft.bundle.audit.id}/evidence/${file.id}`, "POST", {});
        if (!matches(saved) || saved.status !== "ready") throw unconfirmed();
      };
      // A completed upload can outlive a lost confirmation response. Check it before sending bytes again.
      let uploaded = false;
      if (reservation.existing) {
        try {
          await confirm();
          uploaded = true;
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 422) throw error;
        }
      }
      if (!uploaded) {
        const {
          data: { session },
        } = await createClient().auth.getSession();
        if (!session)
          throw new ApiError(
            "Sign in again to synchronise. Your photos remain on this device.",
            401,
          );
        const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!),
          endpoint = `https://${url.hostname.split(".")[0]}.storage.supabase.co/storage/v1/upload/resumable`;
        await new Promise<void>((resolve, reject) => {
          const upload = new Upload(file.file, {
            endpoint,
            chunkSize: 6 * 1024 * 1024,
            retryDelays: [0, 1000, 3000, 5000],
            uploadDataDuringCreation: true,
            removeFingerprintOnSuccess: true,
            fingerprint: async () =>
              `audit-studio:${draft.userId}:${draft.bundle.audit.id}:${file.id}`,
            metadata: {
              bucketName: STUDIO_BUCKET,
              objectName: reservation.source_path,
              contentType: file.type,
              cacheControl: "3600",
            },
            headers: {
              authorization: `Bearer ${session.access_token}`,
              apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
              "x-upsert": "false",
            },
            onSuccess: () => resolve(),
            onError: reject,
          });
          upload
            .findPreviousUploads()
            .then((previous) => {
              if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
              upload.start();
            })
            .catch(reject);
        });
        await confirm();
      }
    }
    await markFileSynced(file);
    done++;
    onProgress?.(done, pending.length, { id: file.id, state: "online" });
  };
  let index = 0,
    failure: unknown;
  const worker = async () => {
    while (index < pending.length && !failure) {
      const file = pending[index++];
      try {
        await uploadOne(file);
      } catch (e) {
        failure = e;
        onProgress?.(done, pending.length, { id: file.id, state: "failed" });
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(3, pending.length) }, worker),
  );
  if (failure) throw failure;
  assertActive();
  return api<AuditBundle>(`audits/${draft.bundle.audit.id}`, "PUT", {
    revision: draft.baseRevision,
    operationId: draft.operationId,
    document: draft.document,
  });
}
