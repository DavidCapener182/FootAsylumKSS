"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, Camera, ChevronDown, CheckCircle2, FileText, Loader2, Maximize2, Paperclip, Smartphone, Trash2 } from "lucide-react";
import { fileStatus, type FileUploadState } from "@/lib/audit-studio/upload-status";
import { MAX_QUESTION_EVIDENCE } from "@/lib/audit-studio/template";
import type { Evidence, EvidenceReference, LocalEvidence } from "@/lib/audit-studio/types";
import { ConfirmAction, Field } from "./controls";
import { EvidenceViewer } from "./evidence-viewer";

type EditEvidence = {
  update: (id: string, changes: Partial<EvidenceReference>) => void;
  remove: (id: string) => void;
  readOnly: boolean;
  auditId: string;
  retrySync?: () => void;
};

export function EvidenceControls({
  questionId,
  references,
  files,
  stored,
  auditId,
  readOnly,
  add,
  update,
  remove,
  children,
  feedback,
  transfers,
  checkingFiles,
  retrySync,
}: EditEvidence & {
  transfers?: Record<string, FileUploadState>;
  checkingFiles?: boolean;
  questionId: string;
  references: EvidenceReference[];
  files: LocalEvidence[];
  stored: Evidence[];
  add: (id: string, files: FileList | null) => void;
  children?: ReactNode;
  feedback?: { error?: string };
}) {
  const atLimit = references.length >= MAX_QUESTION_EVIDENCE;
  if (readOnly && !references.length && !children && !feedback) return null;
  return (
    <div className="studio-evidence">
      {!children && (
        <h4 className="studio-kicker">
          Evidence · {references.length} / {MAX_QUESTION_EVIDENCE}
        </h4>
      )}
      <div className="studio-quick">
        {children}
        {!readOnly && !atLimit && (
          <>
            <label className="studio-upload">
              <Camera size={18} aria-hidden="true" /> Camera
              <input
                aria-label="Take a photo"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={e => {
                  add(questionId, e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="studio-upload">
              <Paperclip size={17} aria-hidden="true" /> {children ? "Files" : "Photos / files"}
              <input
                aria-label="Choose photos or PDF files"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
                onChange={e => {
                  add(questionId, e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </>
        )}
      </div>
      {feedback &&
        (feedback.error ? (
          <p role="alert" className="studio-error my-2">
            {feedback.error}
          </p>
        ) : (
          <p role="status" className="py-3 text-sm font-semibold">
            Saving attachments on this device…
          </p>
        ))}
      {references.length > 0 && (
        <>
          {children && (
            <p className="studio-evidence-count">
              {references.length} / {MAX_QUESTION_EVIDENCE} attachments{atLimit && " · Limit reached"}
            </p>
          )}
          <div className="studio-photos">
            {references.map(ref => (
              <EvidenceCard
                key={ref.id}
                reference={ref}
                transfer={transfers?.[ref.id]}
                checking={checkingFiles}
                retrySync={retrySync}
                file={files.find(f => f.id === ref.id)}
                stored={stored.find(f => f.id === ref.id)}
                auditId={auditId}
                readOnly={readOnly}
                update={update}
                remove={remove}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const states = {
  checking: { label: "Checking file…", icon: Loader2 },
  device: { label: "On device", icon: Smartphone },
  uploading: { label: "Uploading…", icon: Loader2 },
  online: { label: "Saved online", icon: CheckCircle2 },
  failed: { label: "Retry needed", icon: AlertCircle },
  unavailable: { label: "File unavailable", icon: AlertCircle },
};

function EvidenceCard({
  reference: ref,
  checking,
  transfer,
  retrySync,
  file,
  stored,
  auditId,
  readOnly,
  update,
  remove,
}: EditEvidence & {
  reference: EvidenceReference;
  checking?: boolean;
  transfer?: FileUploadState;
  file?: LocalEvidence;
  stored?: Evidence;
}) {
  const [viewing, setViewing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [localUrl, setLocalUrl] = useState("");
  const [broken, setBroken] = useState(false);
  const name = file?.name || stored?.file_name || "Audit attachment";
  const type = file?.type || stored?.file_type || "";
  const pdf = type === "application/pdf";
  const remoteUrl = `/api/audit-studio/audits/${auditId}/evidence/${ref.id}`;
  const preview = file?.preview || file?.file;
  useEffect(() => {
    setBroken(false);
    if (!preview || pdf) {
      setLocalUrl("");
      return;
    }
    const url = URL.createObjectURL(preview);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview, pdf]);
  const label = ref.caption || name;
  const state = fileStatus(file, stored, transfer, checking);
  const useRemote = broken && state === "online" && !!localUrl;
  const { label: statusLabel, icon: Icon } = states[state];
  return (
    <div className="studio-photo">
      {viewing && (
        <EvidenceViewer
          open
          onOpenChange={setViewing}
          url={remoteUrl}
          file={useRemote ? undefined : /image\/hei[cf]/.test(type) ? preview : file?.file}
          label={[label, ref.location].filter(Boolean).join(" · ")}
        />
      )}
      {confirm && (
        <ConfirmAction
          title="Remove this attachment?"
          destructive
          confirm="Remove"
          cancel="Keep file"
          onClose={() => setConfirm(false)}
          onConfirm={() => remove(ref.id)}
        >
          <p>{label} will no longer be included in this audit or its PDF.</p>
        </ConfirmAction>
      )}
      <button className="studio-photo-open" disabled={state === "checking" || state === "unavailable"} aria-label={`View ${label}`} onClick={() => setViewing(true)}>
        {state === "checking" || state === "unavailable" ? (
          <Icon size={24} aria-hidden />
        ) : pdf || (broken && !useRemote) ? (
          <span>
            <FileText size={24} />
            {pdf ? "View PDF" : "View attachment"}
          </span>
        ) : (
          (localUrl || !file) && (
            // Device blobs and authenticated thumbnails must be read directly by this browser.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={label}
              loading="lazy"
              src={useRemote ? remoteUrl : localUrl || remoteUrl}
              onError={() => setBroken(true)}
            />
          )
        )}
        {state !== "checking" && state !== "unavailable" && <Maximize2 size={16} aria-hidden="true" />}
      </button>
      <div className="studio-photo-text">
        <div className="flex items-center justify-between gap-1">
          <p className="min-w-0 text-xs">{name}</p>
          {!readOnly && (
            <button className="studio-remove" aria-label={`Remove ${label}`} onClick={() => setConfirm(true)}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
        <div className="studio-file-state" data-state={state}>
          <span>
            <Icon size={15} aria-hidden className={state === "uploading" || state === "checking" ? "motion-safe:animate-spin" : ""} />
            <span className="sr-only">{name} · </span>{statusLabel}
          </span>
          {state === "failed" && !readOnly && retrySync && (
            <button type="button" onClick={retrySync} aria-label={`Retry sync for ${name}`}>Retry sync</button>
          )}
        </div>
        {(ref.caption || ref.location) && (
          <p className="mt-1 text-sm font-medium">
            {[ref.caption, ref.location].filter(Boolean).join(" · ")}
          </p>
        )}
        {!readOnly && (
          <details>
            <summary>
              Caption &amp; location <ChevronDown size={16} />
            </summary>
            <Field
              label="Caption"
              value={ref.caption}
              multiline
              onChange={v => update(ref.id, { caption: v })}
            />
            <Field label="Location" value={ref.location} onChange={v => update(ref.id, { location: v })} />
          </details>
        )}
      </div>
    </div>
  );
}
