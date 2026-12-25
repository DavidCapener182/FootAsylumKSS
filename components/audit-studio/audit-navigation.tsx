"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Cloud,
  Download,
  FileText,
  History,
  List,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Smartphone,
  WifiOff,
  X,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { describeUpload, type UploadProgress } from "@/lib/audit-studio/upload-status";
import { checkLabel, sectionGuide } from "@/lib/audit-studio/visit-guide";
import { auditLabel } from "@/lib/audit/cycles";
import { formatScore, type ReviewDetail } from "@/lib/audit-studio/scoring";
import type {
  AuditBundle,
  AuditDocument,
  ScoreResult,
  StudioSection,
  StudioTemplate,
} from "@/lib/audit-studio/types";
import {
  checkProgress,
  reviewPage,
  sectionTitle,
  visitLabel,
  STAFF_STEP,
  findInVisit,
  visitStepNumber,
} from "@/lib/audit-studio/workspace";
import { button, input, primary } from "./controls";
import { VisitHelp } from "./visit-help";

export type Navigate = (page: number, target?: string) => void;

type Progress = ReturnType<typeof checkProgress>;
export function AuditHeader({
  doc,
  progress,
  online,
  status,
  upload,
  readOnly,
  busy,
  onBack,
  showTools,
  review,
  onReview,
}: {
  doc: AuditDocument;
  progress: Progress;
  online: boolean;
  status: string;
  upload?: UploadProgress;
  readOnly: boolean;
  busy: boolean;
  onBack: () => void;
  showTools: () => void;
  review: boolean;
  onReview: () => void;
}) {
  const error = status === "Needs attention";
  const local = status === "Saved on this device";
  const saving = status.startsWith("Saving") || status === "Syncing" || !!upload;
  const uploading = upload && upload.done < upload.total;
  const StatusIcon = error ? AlertCircle : !online ? WifiOff : saving ? Loader2 : local ? Smartphone : Cloud;
  let label = local ? "On device" : "Saved";
  if (saving) label = upload?.total ? "Saving draft" : "Saving";
  if (uploading) label = upload.total === 1 ? "Uploading" : `${upload.done}/${upload.total} files online`;
  if (!online) label = "Offline";
  if (error) label = "Check save";
  return (
    <header className="studio-toolbar">
      <button className="studio-exit" aria-label="Back to Audit Studio" disabled={busy} onClick={onBack}>
        <ArrowLeft size={20} />
      </button>
      <div className="studio-identity">
        <h1>{doc.site.storeName || "Store name needed"}</h1>
        <p>
          <span>{doc.purpose === "store" ? "Store audit" : "Practice"}</span>
          <span className="studio-meta">
            {doc.site.storeCode} · {visitLabel(doc.site.visitDate)}
          </span>
          <span>{readOnly ? "Read-only" : `${progress.answered}/${progress.total} checks`}</span>
        </p>
      </div>
      <button
        className="studio-save"
        data-warning={error || !online || local}
        aria-label={`Audit tools and save status, ${online ? describeUpload(upload) || (upload ? "Saving draft" : status) : "offline"}`}
        onClick={showTools}
      >
        <StatusIcon aria-hidden className={StatusIcon === Loader2 ? "motion-safe:animate-spin" : ""} size={17} />
        <span role="status">{label}</span>
        <ChevronDown size={14} />
      </button>
      {!review && (
        <button className="studio-review-link" onClick={onReview}>
          <ClipboardCheck size={17} /> Review
        </button>
      )}
      <div
        role="progressbar"
        aria-label="Audit checks answered"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.answered}
        className="studio-progress"
      >
        <span style={{ transform: `scaleX(${progress.percent / 100})` }} />
      </div>
    </header>
  );
}

export function SectionHeading({
  active,
  count,
  score,
  progress,
  filter,
}: {
  filter?: ReactNode;
  active: StudioSection;
  count: number;
  score: ScoreResult;
  progress: Progress;
}) {
  const result = score.sections.find(s => s.page === active.page);
  const skipped = active.checks.filter(q => progress.skipped.some(id => id === q.id)).length;
  return (
    <header className="studio-heading">
      <div className="studio-section-title">
        <div>
          <p className="studio-kicker">
            Step {String(visitStepNumber(active.page)).padStart(2, "0")} / {count}
          </p>
          <h2 className="studio-display" tabIndex={-1} id="studio-page-title">
            {sectionTitle(active)}
          </h2>
        </div>
        {!!active.checks.length && result && (
          <div className="studio-section-count">
            <b>
              {Math.max(0, result.answered - skipped)} / {active.checks.length - skipped}
            </b>
            <span>{result.unanswered ? "answered" : formatScore(result.percentage)}</span>
          </div>
        )}
      </div>
      {!!active.checks.length && (
        <div className="studio-heading-actions">
          <details className="studio-guide">
            <summary>
              <BookOpen size={16} /> What to check <ChevronDown size={15} />
            </summary>
            <div>
              <p>{sectionGuide(active)}</p>
            </div>
          </details>
          {filter}
        </div>
      )}
    </header>
  );
}

export function SectionList({
  page,
  template,
  progress,
  score,
  navigate,
  issues,
  staffCount,
  review,
}: {
  page: number;
  template: StudioTemplate;
  progress: Progress;
  score: ScoreResult;
  navigate: Navigate;
  issues: ReviewDetail[];
  staffCount: number;
  review: () => void;
}) {
  const [query, setQuery] = useState("");
  const selected = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const item = selected.current;
    const container = list.current;
    if (item && container) {
      const top = item.getBoundingClientRect().top - container.getBoundingClientRect().top;
      if (top < 0 || top + item.offsetHeight > container.clientHeight) {
        container.scrollTop += top - container.clientHeight / 3;
      }
    }
  }, [page, query]);
  const { sections, fields, matches } = useMemo(() => findInVisit(template, query), [template, query]);
  return (
    <nav aria-label="Audit sections" className="studio-index">
      <div className="studio-index-top">
        <div className="studio-index-stats">
          <strong>
            {progress.answered} / {progress.total} checks
          </strong>
          <span>{progress.percent}%</span>
        </div>
        <div className="studio-track">
          <span style={{ transform: `scaleX(${progress.percent / 100})` }} />
        </div>
        <div className="studio-index-stats">
          <span>Audit score</span>
          <strong>
            {score.answered === score.total ? formatScore(score.percentage) : "After all checks"}
          </strong>
        </div>
        {!!progress.skipped.length && (
          <p>
            {progress.skipped.length} interview{" "}
            {progress.skipped.length === 1 ? "check counts" : "checks count"} once assessed.
          </p>
        )}
        <div className="studio-search">
          <Search size={16} />
          <input
            aria-label="Search sections and checks"
            className={input}
            placeholder="Find a section or question"
            value={query}
            onChange={e => setQuery(e.target.value)}
            inputMode="search"
          />
          {query && (
            <button aria-label="Clear section search" onClick={() => setQuery("")}>
              <X size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="studio-index-items" ref={list}>
        {sections.map(s => {
          const result = score.sections.find(x => x.page === s.page);
          const outstanding = issues.filter(i => reviewPage(i) === s.page).length > (result?.unanswered || 0);
          const excluded = s.checks.filter(q => progress.skipped.some(id => q.id === id)).length;
          const active = page === s.page;
          return (
            <button
              key={s.page}
              aria-current={active ? "step" : undefined}
              ref={active ? selected : null}
              onClick={() => {
                setQuery("");
                navigate(s.page);
              }}
            >
              <span className="studio-step">{String(visitStepNumber(s.page)).padStart(2, "0")}</span>
              <span>{sectionTitle(s)}</span>
              {s.page === STAFF_STEP && !outstanding && (
                <small className="flex items-center gap-1">
                  <MessageSquare size={15} />
                  {staffCount}/2
                </small>
              )}
              {outstanding ? (
                <AlertCircle size={16} aria-label="Missing details" className="text-amber-800" />
              ) : (
                result &&
                s.checks.length > 0 &&
                (result.unanswered === 0 ? (
                  <Check size={17} aria-label="Answered" className="text-emerald-800" />
                ) : (
                  <small>
                    {Math.max(0, result.answered - excluded)}/{s.checks.length - excluded}
                  </small>
                ))
              )}
            </button>
          );
        })}
        {fields.map(({ page, target, title, group }) => (
          <button
            key={target}
            onClick={() => {
              setQuery("");
              navigate(page, target);
            }}
          >
            <span className="text-left">
              <small className="block">{group}</small>
              {title}
            </span>
            <ChevronRight size={16} aria-hidden />
          </button>
        ))}
        {matches.map(q => (
          <button
            key={q.id}
            onClick={() => {
              setQuery("");
              navigate(Number(q.id.split(".")[0]), `audit-question-${q.id}`);
            }}
          >
            <span className="studio-step">{q.id}</span>
            <span>{checkLabel(q)}</span>
          </button>
        ))}
        {!sections.length && !fields.length && !matches.length && (
          <p role="status" className="p-3 text-sm">
            No matches. Try a word like “ladder” or a number like 13.02.
          </p>
        )}
      </div>
      <div className="studio-index-bottom">
        <button
          onClick={review}
          className={`${primary} w-full`}
          aria-current={page === 0 ? "step" : undefined}
        >
          Review audit {issues.length > 0 && <span>({issues.length})</span>} <ArrowRight size={16} />
        </button>
      </div>
    </nav>
  );
}

export function AuditNavigation({
  page,
  last,
  issues,
  previous,
  next,
  sections,
  completed,
  blocked,
  returning,
}: {
  page: number;
  last: number;
  issues: number;
  previous: () => void;
  next: () => void;
  sections: () => void;
  completed: boolean;
  blocked: boolean;
  returning: boolean;
}) {
  const reviewing = page === 0;
  const label = returning
    ? "Interview"
    : reviewing
      ? completed
        ? "View PDF"
        : issues
          ? "Fix next"
          : "Finish"
      : page === last
        ? "Review"
        : "Next";
  return (
    <nav aria-label="Audit page navigation" className="studio-footer">
      <div>
        <button className="studio-previous" onClick={previous}>
          <ChevronLeft size={18} /> {page === 1 ? "Exit" : "Back"}
        </button>
        <button className="studio-section-button" onClick={sections}>
          <List size={18} /> Sections
        </button>
        <span className="studio-footer-caption">
          {reviewing ? "Final review" : `Step ${page} of ${last}`}
        </span>
        <button
          className={primary}
          onClick={next}
          disabled={blocked}
          aria-label={returning ? "Return to staff interview" : undefined}
        >
          {label} <ChevronRight size={18} />
        </button>
      </div>
    </nav>
  );
}

export function AuditTools({
  bundle,
  doc,
  status,
  upload,
  online,
  readOnly,
  prepared,
  busy,
  error,
  sync,
  prepare,
  close,
}: {
  bundle: AuditBundle;
  doc: AuditDocument;
  status: string;
  upload?: UploadProgress;
  online: boolean;
  readOnly: boolean;
  prepared: boolean;
  busy: boolean;
  error: string;
  sync: () => void;
  prepare: () => void;
  close: () => void;
}) {
  return (
    <Sheet
      open
      onOpenChange={open => {
        if (!open) close();
      }}
    >
      <SheetContent className="studio-surface studio-sheet sm:w-[450px]">
        <header className="studio-sheet-header">
          <SheetTitle>Audit tools</SheetTitle>
          <SheetDescription>
            {doc.site.storeName} · {doc.site.storeCode} · {visitLabel(doc.site.visitDate)}
          </SheetDescription>
        </header>
        <div className="studio-sheet-body space-y-6">
          {error && (
            <p role="alert" className="studio-error">
              {error}
            </p>
          )}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-base font-semibold">
              {online ? <Cloud size={18} /> : <WifiOff size={18} />}
              {online ? "Online" : "Offline"}
            </h3>
            <p role="status">
              {online && upload
                ? describeUpload(upload) || "Saving draft…"
                : !online && status === "Saved online" ? "Saved online before disconnecting" : status}
            </p>
            {bundle.audit.status === "draft" && (
              <>
                <button
                  className={`${button} w-full`}
                  onClick={sync}
                  disabled={!online || readOnly || busy || status === "Syncing" || !!upload}
                >
                  <RefreshCw size={16} /> {status === "Needs attention" ? "Retry sync" : "Sync now"}
                </button>
                <div className="border-t pt-4">
                  <h3 className="text-base font-semibold">Work offline</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {prepared
                      ? "This draft and its evidence are available in this browser. Keep the site data until your changes sync."
                      : "Prepare this draft and its evidence before leaving the connection. Reconnect to sync and complete the audit."}
                  </p>
                </div>
                <button
                  className={`${button} w-full`}
                  disabled={!online || readOnly || busy}
                  onClick={prepare}
                >
                  {prepared ? <Check size={16} /> : <Download size={16} />}
                  {prepared ? "Prepared for offline" : "Prepare for offline"}
                </button>
              </>
            )}
          </section>
          <VisitHelp online={online} inVisit />
          <section className="border-t pt-4">
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <History size={18} /> Previous store reports
            </h3>
            {!bundle.history?.length ? (
              <p className="mt-3 text-slate-600">No earlier reports are linked to this store.</p>
            ) : (
              <ul className="divide-y">
                {bundle.history.map(h => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <strong>
                        {h.kind} · {h.audit_number ? auditLabel(h.audit_year, h.audit_number) : h.audit_year}
                      </strong>
                      <p className="text-sm text-slate-600">
                        {visitLabel(h.visit_date)}
                        {h.percentage !== null && ` · ${formatScore(Number(h.percentage))}`}
                      </p>
                    </div>
                    {h.pdf_path && online ? (
                      <a
                        className={button}
                        href={`/api/audit-studio/audits/${bundle.audit.id}/history/${h.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <FileText size={16} />
                        Open PDF
                      </a>
                    ) : (
                      <span className="text-xs text-slate-600">
                        {h.pdf_path ? "Reconnect to open" : "Held in existing archive"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <footer className="studio-sheet-footer">
          <button className={`${primary} w-full`} onClick={close}>
            Back to audit
          </button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
