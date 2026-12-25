import type { Evidence, LocalEvidence } from "./types";

export type FileUploadState = "uploading" | "online" | "failed";
export type FileUpload = { id: string; state: FileUploadState };
export type UploadProgress = { done: number; total: number };

export function describeUpload(progress?: UploadProgress) {
  if (!progress?.total) return "";
  const { done, total } = progress;
  const count = total === 1 ? "attachment" : "attachments";
  // Upload confirmation and saving the draft are separate server requests.
  return `${done} of ${total} ${count} saved online` + (done === total ? ". Saving draft…" : "");
}

export function fileStatus(
  file?: LocalEvidence,
  stored?: Evidence,
  transfer?: FileUploadState,
  checking = false,
) {
  if (file?.synced || stored?.status === "ready") return "online";
  return transfer || (file ? "device" : checking ? "checking" : "unavailable");
}
