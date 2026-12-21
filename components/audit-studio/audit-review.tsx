"use client";

import { visitFraEnabled } from "@/lib/audit-studio/config";

import { DraftLink } from "../fra-pilot/draft-link";

import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  FilePenLine,
  ListChecks,
  MessageSquare,
  Paperclip,
} from "lucide-react";
import { auditLabel } from "@/lib/audit/cycles";
import type { AuditBundle, AuditDocument, ScoreResult, StudioTemplate } from "@/lib/audit-studio/types";
import { formatScore, type ReviewDetail } from "@/lib/audit-studio/scoring";
import { checkLabel, sectionTitle } from "@/lib/audit-studio/visit-guide";
import { reviewGroups, visitLabel, type checkProgress } from "@/lib/audit-studio/workspace";
import type { Navigate } from "./audit-navigation";
import { ConfirmAction, button } from "./controls";
import { ActionList } from "./sign-off";

type Details = {
  template: StudioTemplate;
  details: ReviewDetail[];
  goToDetail: (item: ReviewDetail) => void;
};

function DetailList({ template, details, goToDetail }: Details) {
  const checks = template.sections.flatMap(s => s.checks);
  const link = (detail: ReviewDetail, index: number) => {
    const question = checks.find(q => q.id === detail.questionId);
    return (
      <li key={index}>
        <button onClick={() => goToDetail(detail)}>
          <span>
            {question && (
              <small>
                {question.id} · {checkLabel(question)}
              </small>
            )}
            <strong>{detail.message}</strong>
          </span>
          <ChevronRight aria-hidden size={17} />
        </button>
      </li>
    );
  };
  return (
    <div className="studio-detail-groups">
      {reviewGroups(template, details).map(({ page, title, rows }) =>
        rows.length === 1 ? (
          <ul className="studio-review-list" key={page}>
            {link(rows[0], 0)}
          </ul>
        ) : (
          <details key={page} className="studio-group">
            <summary>
              <span>{title}</span>
              <span className="studio-group-count">{rows.length} items</span>
              <ChevronDown size={18} aria-hidden />
            </summary>
            <ul className="studio-review-list">{rows.map(link)}</ul>
          </details>
        ),
      )}
    </div>
  );
}

function PublishedReport({
  bundle,
  online,
  busy,
  revise,
  publish,
}: {
  bundle: AuditBundle;
  online: boolean;
  busy: boolean;
  revise: () => void;
  publish: () => void;
}) {
  const [confirm, setConfirm] = useState<"revise" | "publish">();
  const store = bundle.audit.document.purpose === "store";
  const publication = bundle.publication;
  return (
    <section className="studio-panel space-y-3">
      <h3 className="text-base font-semibold">Completed report</h3>
      {publication?.completed_planned_date && (
        <p className="flex items-center gap-2 text-sm font-semibold text-[#22613b]">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>
            Planned visit complete ·{" "}
            <span className="whitespace-nowrap">{visitLabel(publication.completed_planned_date)}</span>
          </span>
        </p>
      )}
      {publication && bundle.audit.planned_visit_date && !publication.completed_planned_date && (
        <p className="studio-notice">
          The booking no longer matches this audit. Check the visit in Route Planning.
        </p>
      )}
      <p className="text-[var(--studio-text)]">
        {publication
          ? `Saved to store · ${auditLabel(publication.audit_year, publication.audit_number)}. `
          : store
            ? "The store tracker still needs this report. "
            : "Practice reports stay outside the store tracker. "}
        Answers, signatures and evidence are read-only.
      </p>
      {!online && <p className="studio-notice">Reconnect to open the PDF or create a revision.</p>}
      {visitFraEnabled() && store && bundle.audit.document.fraCapture && (
        <div className="space-y-2 rounded-xl bg-[#edf4e8] p-3">
          <strong>Fire risk assessment</strong>
          {!(bundle.fraDraft && "signed" in bundle.fraDraft && bundle.fraDraft.signed) && (
            <p>Review the answers, photos and recommendations. Signing the FRA updates the tracker and saves the PDF to the store.</p>
          )}
          <DraftLink id={bundle.audit.id} initial={bundle.fraDraft} online={online} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {store && !publication && (
          <button className={button} disabled={!online || busy} onClick={() => setConfirm("publish")}>
            Retry saving to store
          </button>
        )}
        <button className={button} disabled={!online || busy} onClick={() => setConfirm("revise")}>
          <FilePenLine size={17} /> Create linked revision
        </button>
      </div>
      {confirm && (
        <ConfirmAction
          title={confirm === "revise" ? "Create a linked revision?" : "Save this report to the store?"}
          confirm={confirm === "revise" ? "Create revision" : "Save to store"}
          cancel="Cancel"
          onClose={() => setConfirm(undefined)}
          onConfirm={() => {
            setConfirm(undefined);
            if (online) (confirm === "revise" ? revise : publish)();
          }}
        >
          {confirm === "revise"
            ? "This creates a new draft. The original report stays unchanged."
            : `This sends the score, report and actions to the store tracker for ${bundle.audit.document.site.storeName}.`}
        </ConfirmAction>
      )}
    </section>
  );
}

export function AuditReview({
  bundle,
  nextStore,
  doc,
  score,
  progress,
  issues,
  recommendations,
  goToDetail,
  navigate,
  online,
  busy,
  revise,
  publish,
  saveMessage,
}: {
  bundle: AuditBundle;
  nextStore?: ReactNode;
  doc: AuditDocument;
  score: ScoreResult;
  progress: ReturnType<typeof checkProgress>;
  issues: ReviewDetail[];
  recommendations: ReviewDetail[];
  goToDetail: Details["goToDetail"];
  navigate: Navigate;
  online: boolean;
  busy: boolean;
  revise: () => void;
  publish: () => void;
  saveMessage?: ReactNode;
}) {
  const { template, audit } = bundle;
  const completed = audit.status === "completed";
  const provisional = !completed && score.total > score.answered;
  const staffCount = doc.staffInterviews?.length || 0;
  return (
    <section className="studio-stack">
      <header className="studio-section-title">
        <div>
          <p className="studio-kicker">
            {visitLabel(doc.site.visitDate)} · {doc.purpose === "store" ? "Store audit" : "Practice"}
          </p>
          <h2 tabIndex={-1} id="studio-page-title" className="studio-display">
            {completed ? "Audit report" : "Review audit"}
          </h2>
        </div>
      </header>
      <div className="studio-score">
        <div>
          <p>{provisional ? "Checks completed" : "Audit score"}</p>
          <strong className="studio-display">
            {provisional ? `${progress.percent}%` : formatScore(score.percentage)}
          </strong>
          <span data-status={score.outcome}>
            {provisional && score.outcome !== "Fail" ? "In progress" : score.outcome}
          </span>
        </div>
        <ul>
          <li>
            <ListChecks size={17} aria-hidden />
            {progress.answered} / {progress.total} checks
          </li>
          <li>
            <MessageSquare size={16} aria-hidden />
            {staffCount} {staffCount === 1 ? "interview" : "interviews"}
          </li>
          <li>
            <Paperclip size={16} aria-hidden />
            {doc.evidence.length} {doc.evidence.length === 1 ? "attachment" : "attachments"}
          </li>
        </ul>
      </div>
      {nextStore}
      {provisional && (
        <p className="text-sm text-[var(--studio-text)]">
          The audit score will appear when you’ve answered all the checks.
        </p>
      )}
      {!!score.reasons.length && (
        <ul className="studio-reasons">
          {score.reasons.map((reason, i) => (
            <li key={i}>{reason}</li>
          ))}
        </ul>
      )}
      {completed ? (
        <PublishedReport bundle={bundle} online={online} busy={busy} revise={revise} publish={publish} />
      ) : (
        audit.status === "draft" &&
        (issues.length ? (
          <section className="studio-panel studio-required">
            <h3 id="audit-review-details">
              {issues.length} {issues.length === 1 ? "detail" : "details"} still needed
            </h3>
            <DetailList template={template} details={issues} goToDetail={goToDetail} />
          </section>
        ) : (
          <div className="studio-panel">
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <CheckCircle2 size={18} aria-hidden />
              {saveMessage ? "All required details recorded" : "Ready to complete"}
            </h3>
            <p className="mt-2 text-sm leading-6 text-[var(--studio-text)]">
              {doc.purpose === "store"
                ? "Finishing sends the score, actions and PDF to the store tracker." + (visitFraEnabled() ? " You’ll get a separate fire assessment draft to review." : "")
                : "Finishing will create a practice PDF. This audit stays outside the store tracker."}
            </p>
            {saveMessage && <div className="mt-3">{saveMessage}</div>}
          </div>
        ))
      )}
      {recommendations.length > 0 && (
        <details className="studio-group studio-panel">
          <summary>
            <span>Optional details</span>
            <span className="studio-group-count">{recommendations.length}</span>
            <ChevronDown size={18} aria-hidden />
          </summary>
          <DetailList template={template} details={recommendations} goToDetail={goToDetail} />
        </details>
      )}
      <ActionList doc={doc} template={template} navigate={navigate} />
      <details className="studio-group studio-panel">
        <summary>
          <span>Section scores</span>
          <span className="studio-group-count">
            {!provisional && `${score.earned} / ${score.applicable} pts`}
          </span>
          <ChevronDown size={18} aria-hidden />
        </summary>
        <ul className="studio-review-list">
          {score.sections
            .filter(s => s.applicable || s.answered || s.unanswered)
            .map(s => (
              <li key={s.page}>
                <button onClick={() => navigate(s.page)}>
                  <span>
                    <strong>{sectionTitle(s)}</strong>
                    <small>
                      {s.unanswered ? `${s.unanswered} unanswered` : `${s.earned} / ${s.applicable} pts`}
                      {s.core && " · 70% target"}
                    </small>
                  </span>
                  {!s.unanswered && <strong>{formatScore(s.percentage)}</strong>}
                  <ChevronRight aria-hidden size={17} />
                </button>
              </li>
            ))}
        </ul>
      </details>
    </section>
  );
}
