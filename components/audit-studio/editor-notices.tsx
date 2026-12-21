"use client";

import { visitFraEnabled } from "@/lib/audit-studio/config";

import { DraftLink } from "../fra-pilot/draft-link";

import { useState, type ReactNode } from "react";
import { AlertTriangle, ChevronDown, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { changesBetween } from "@/lib/audit-studio/conflicts";
import type { AuditBundle, AuditDocument } from "@/lib/audit-studio/types";
import { visitLabel } from "@/lib/audit-studio/workspace";
import { auditLabel } from "@/lib/audit/cycles";
import { auditReportFilename } from "@/lib/audit-studio/report-filename";
import { button, ConfirmAction, primary } from "./controls";
import { EvidenceViewer } from "./evidence-viewer";

export function ConflictNotice({
  doc,
  conflict,
  choose,
  busy,
}: {
  doc: AuditDocument;
  conflict: AuditBundle;
  choose: (local: boolean) => void;
  busy: boolean;
}) {
  const [local, setLocal] = useState<boolean>();
  const differences = changesBetween(doc, conflict.audit.document, conflict.template);
  const canReplace = conflict.audit.status === "draft";
  return (
    <section className="studio-panel studio-stack mb-4 !border-amber-400">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <AlertTriangle size={18} aria-hidden />
        Choose which changes to keep
      </h2>
      <p>
        Another device saved revision {conflict.audit.revision}. Review the differences before choosing a
        version.
        {!canReplace && " This audit is locked. Only the saved online version is available."}
      </p>
      {differences.length ? (
        <details className="studio-group studio-panel">
          <summary>
            <span>
              {differences.length} {differences.length === 1 ? "difference" : "differences"}
            </span>
            <ChevronDown size={17} />
          </summary>
          {differences.map((difference, i) => (
            <div key={i} className="studio-group-body">
              <h3 className="font-semibold">{difference.label}</h3>
              <dl className="mt-2 grid gap-4 md:grid-cols-2">
                <div>
                  <dt className="studio-kicker mb-1">This device</dt>
                  <dd className="whitespace-pre-line">{difference.local}</dd>
                </div>
                <div>
                  <dt className="studio-kicker mb-1">Saved online</dt>
                  <dd className="whitespace-pre-line">{difference.online}</dd>
                </div>
              </dl>
            </div>
          ))}
        </details>
      ) : (
        <p>No answer differences found. Load the online version to continue.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className={primary}
          disabled={busy}
          onClick={() => (differences.length ? setLocal(false) : choose(false))}
        >
          Use saved online version
        </button>
        {canReplace && !!differences.length && (
          <button className={button} disabled={busy} onClick={() => setLocal(true)}>
            Keep this device’s changes
          </button>
        )}
      </div>
      {local !== undefined && (
        <ConfirmAction
          title={local ? "Replace the online draft?" : "Replace this device’s copy?"}
          confirm={local ? "Use device copy" : "Use online copy"}
          cancel="Compare again"
          onClose={() => setLocal(undefined)}
          onConfirm={() => {
            setLocal(undefined);
            choose(local);
          }}
        >
          {local
            ? "Your local changes will replace the saved online draft when this device syncs."
            : "This discards any unsynced answers and attachment changes on this device."}
        </ConfirmAction>
      )}
    </section>
  );
}

export function BuildingReport() {
  return (
    <Dialog open>
      <DialogContent
        className="studio-surface studio-confirm studio-building text-center"
        onEscapeKeyDown={e => e.preventDefault()}
        onInteractOutside={e => e.preventDefault()}
      >
        <Loader2 aria-hidden size={36} className="mx-auto text-emerald-800 motion-safe:animate-spin" />
        <DialogTitle className="studio-display text-3xl">Preparing your report</DialogTitle>
        <DialogDescription role="status" className="leading-6">
          The PDF will open here once the signatures and evidence are ready. Reports with lots of photos can
          take a few minutes.
        </DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

export function CompletedViewer({
  bundle,
  nextStore,
  close,
  error,
}: {
  bundle: AuditBundle;
  nextStore?: ReactNode;
  close: () => void;
  error: string;
}) {
  const { audit, publication } = bundle;
  const { site, purpose } = audit.document;
  const fraLink = visitFraEnabled() && purpose === "store" && audit.document.fraCapture && (
    <DraftLink id={audit.id} initial={bundle.fraDraft} />
  );
  return (
    <EvidenceViewer
      open
      onOpenChange={open => {
        if (!open) close();
      }}
      url={`/api/audit-studio/audits/${audit.id}/report`}
      label={`${site.storeName} · ${visitLabel(site.visitDate)}`}
      title="Audit report"
      downloadName={auditReportFilename(site)}
      actions={
        <>
          {error && (
            <p role="alert" className="text-sm text-red-800">
              {error}
            </p>
          )}
          {purpose !== "store" ? (
            <p className="text-xs text-[var(--studio-text)]">
              Practice report · Kept outside the store tracker
            </p>
          ) : publication ? (
            <p className="text-sm text-emerald-800">
              Saved to {site.storeName} · {auditLabel(publication.audit_year, publication.audit_number)}
            </p>
          ) : (
            <button className={button} onClick={close}>
              Review store saving options
            </button>
          )}
          {nextStore ? (
            <div className="studio-report-actions">
              {fraLink}
              {nextStore}
            </div>
          ) : fraLink}
        </>
      }
    />
  );
}
