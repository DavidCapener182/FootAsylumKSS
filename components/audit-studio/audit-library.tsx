"use client";

import { visitFraEnabled } from "@/lib/audit-studio/config";

import Link from "next/link";
import { useMemo, useState } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  CloudOff,
  FileCheck2,
  Flame,
  FileText,
  Loader2,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { formatScore } from "@/lib/audit-studio/scoring";
import {
  auditList,
  localVisitDate,
  matchesAudit,
  plannedVisits,
  planLabel,
  visitLabel,
} from "@/lib/audit-studio/workspace";
import type { AuditRecord, DeviceDraft, StoreOption, StudioBootstrap } from "@/lib/audit-studio/types";
import { button, ConfirmAction, input, primary } from "./controls";
import { StartAudit, type NewAudit } from "./start-audit";
import { VisitHelp } from "./visit-help";

type Entry = ReturnType<typeof auditList>[number];
type Tab = "draft" | "completed";

function DraftMenu({
  audit,
  onCancel,
  disabled,
}: {
  audit: AuditRecord;
  onCancel: (audit: AuditRecord) => void;
  disabled: boolean;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`More options for ${audit.document.site.storeName}`}
        className="studio-more"
        disabled={disabled}
      >
        <MoreHorizontal size={20} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} collisionPadding={8} className="studio-menu">
          <Menu.Item onSelect={() => onCancel(audit)}>
            <Trash2 size={16} /> Cancel audit
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function AuditRow({
  entry,
  planned,
  featured,
  busy,
  open,
  cancel,
  online,
}: {
  entry: Entry;
  planned?: boolean;
  featured: boolean;
  busy: boolean;
  online: boolean;
  open: (id: string) => void;
  cancel: (audit: AuditRecord) => void;
}) {
  const { audit, pending, score, progress } = entry;
  const { site, purpose } = audit.document;
  const draft = audit.status === "draft";
  const finished = audit.status === "completed";
  const kind = purpose === "store" ? "Store audit" : "Practice";
  return (
    <li className={featured ? "studio-resume" : "studio-row"}>
      <button className="studio-open" disabled={busy} onClick={() => open(audit.id)}>
        {featured ? (
          <>
            <span className="studio-kicker">
              {planned ? "Planned visit" : pending ? "Changes on this device" : "Last edited"} <span>·</span>{" "}
              {planned && pending ? "Changes on this device" : kind}
            </span>
            <span className="studio-resume-info">
              <span className="min-w-0">
                <strong className="studio-display">{site.storeName}</strong>
                <span className="studio-byline">
                  {site.storeCode} · {visitLabel(site.visitDate)}
                </span>
                <span className="studio-byline">{site.auditor}</span>
              </span>
              <span className="studio-dial">
                <svg viewBox="0 0 92 92" aria-hidden="true">
                  <circle
                    cx="46"
                    cy="46"
                    r="41"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="7"
                    opacity=".16"
                  />
                  <circle
                    cx="46"
                    cy="46"
                    r="41"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="7"
                    pathLength="100"
                    strokeDasharray={`${progress.percent} 100`}
                    strokeLinecap={progress.answered ? "round" : "butt"}
                    transform="rotate(-90 46 46)"
                  />
                </svg>
                <strong>
                  {progress.percent}
                  <small>%</small>
                </strong>
                <span>checks</span>
              </span>
            </span>
            <span className="studio-resume-footer">
              <span className="studio-continue">
                Continue audit <ArrowRight size={17} />
              </span>
              <span className="text-right">
                {progress.answered} of {progress.total} checks
                {progress.skipped.length > 0 && (
                  <small className="block text-xs text-[#cbd9cf]">{progress.skipped.length} not asked</small>
                )}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="studio-record-icon">
              {finished ? <FileCheck2 size={21} /> : <ClipboardList size={21} />}
            </span>
            <span className="studio-record-copy">
              <strong>{site.storeName}</strong>
              <span>
                {site.storeCode} · {visitLabel(site.visitDate)} · {site.auditor}
              </span>
              <span>
                {kind}
                {pending && (
                  <span className="studio-pending">
                    <CloudOff size={14} /> Device only
                  </span>
                )}
              </span>
            </span>
            {draft ? (
              <span className="studio-count">
                <span>
                  {progress.answered} / {progress.total} checks
                </span>
                <span className="studio-track">
                  <span style={{ width: `${progress.percent}%` }} />
                </span>
              </span>
            ) : finished ? (
              <span className="studio-result" data-outcome={score.outcome}>
                <b>{formatScore(score.percentage)}</b>
                <span>{score.outcome}</span>
              </span>
            ) : (
              <span className="studio-count">Preparing PDF</span>
            )}
            {!draft && <ChevronRight className="studio-record-arrow" size={17} />}
          </>
        )}
      </button>
      {draft && <DraftMenu audit={audit} onCancel={cancel} disabled={!online || busy} />}
    </li>
  );
}

export function AuditLibrary({
  data,
  runDate,
  deviceDrafts,
  loading,
  online,
  busy,
  error,
  open,
  start,
  cancel,
  clearError,
  tab,
  setTab,
  search,
  setSearch,
}: {
  data?: StudioBootstrap;
  runDate?: string;
  deviceDrafts: DeviceDraft[];
  loading: boolean;
  online: boolean;
  busy: boolean;
  error: string;
  open: (id: string) => void;
  start: (input: NewAudit) => void;
  cancel: (id: string, revision: number) => void;
  clearError: () => void;
  tab: Tab;
  setTab: (value: Tab) => void;
  search: string;
  setSearch: (value: string) => void;
}) {
  const [creating, setCreating] = useState<boolean | StoreOption>(false);
  const [cancelling, setCancelling] = useState<AuditRecord>();
  const entries = useMemo(() => auditList(data, deviceDrafts, !online), [data, deviceDrafts, online]);
  const drafts = entries.filter(e => e.audit.status !== "completed");
  const completed = entries.filter(e => e.audit.status === "completed");
  const results = (tab === "draft" ? drafts : completed).filter(e => matchesAudit(e.audit, search));
  const canStart = !!data && online && !loading;
  const today = localVisitDate();
  const chooseStore = () => {
    clearError();
    setCreating(true);
  };
  const myVisits =
    canStart && tab === "draft" && !search.trim()
      ? plannedVisits(data.stores, today, runDate).filter(store => store.assignedToYou)
      : [];
  const next = myVisits[0];
  const plannedDraft =
    next &&
    results.find(
      ({ audit }) =>
        audit.status === "draft" &&
        audit.store_id === next.id &&
        audit.document.purpose === "store" &&
        !audit.parent_id &&
        (audit.planned_visit_date === undefined
          ? audit.document.site.visitDate === next.plannedDate
          : audit.planned_visit_date === next.plannedDate && audit.planned_manager_id === data?.user.id),
    );
  const matching = plannedDraft
    ? [plannedDraft, ...results.filter(entry => entry !== plannedDraft)]
    : results;
  const featured = !search.trim() && matching[0]?.audit.status === "draft";
  const finishedRun = runDate && canStart && tab === "draft" && !search.trim() && !next;
  const fraLink = visitFraEnabled() &&
    online &&
    data &&
    (tab === "completed" ||
      completed.some(e => e.audit.document.purpose === "store" && e.audit.document.fraCapture)) && (
      <Link className="studio-button mb-3" prefetch={false} href="/audit-studio/fra-pilot">
        <Flame size={17} /> Fire risk assessments <ArrowRight size={16} />
      </Link>
    );
  return (
    <div className="studio-surface studio-library">
      <div className="studio-library-inner">
        <header className="studio-library-top">
          <div>
            <p className="studio-kicker">Health &amp; safety</p>
            <h1 className="studio-display">
              <span className="hidden md:inline">Audit Studio</span>
              <span className="md:hidden">Store visits</span>
            </h1>
          </div>
          <button className={primary} disabled={!canStart || busy} onClick={chooseStore}>
            <Plus size={19} /> New audit
          </button>
        </header>
        {!loading && !online && (
          <div className="studio-notice flex items-center gap-3">
            <WifiOff size={19} /> Offline. Open a draft saved on this device. Reconnect to start or complete
            an audit.
          </div>
        )}
        {!loading && !data && online && !error && (
          <div className="studio-notice">
            Showing device copies.{" "}
            <a className="font-semibold underline" href="/audit-studio">
              Reload online
            </a>
          </div>
        )}
        {error && !creating && (
          <div className="studio-error" role="alert">
            {error}
            <button className={`${button} ml-2`} onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        )}
        <div className="studio-library-filters">
          <div className="studio-tabs" role="group" aria-label="Audit status">
            {(["draft", "completed"] as const).map(value => (
              <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>
                {value === "draft" ? "Drafts" : "Completed"}
                {!loading && <span>{value === "draft" ? drafts.length : completed.length}</span>}
              </button>
            ))}
          </div>
          <div className="studio-library-find">
            <div className="studio-search">
              <Search size={18} />
              <input
                aria-label="Search audits"
                placeholder="Search audits"
                inputMode="search"
                className={input}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button aria-label="Clear search" onClick={() => setSearch("")}>
                  <X size={17} />
                </button>
              )}
            </div>
            <VisitHelp online={online} />
          </div>
        </div>
        {plannedDraft && fraLink}
        {myVisits.length > 1 && (
          <button type="button" className="studio-plan-heading" disabled={busy} onClick={chooseStore}>
            <span>Your planned visits ({myVisits.length})</span>
            <span>
              View all <ChevronRight size={16} />
            </span>
          </button>
        )}
        {next && !plannedDraft && (
          <button
            type="button"
            className="studio-next-visit"
            disabled={busy}
            onClick={() => {
              clearError();
              setCreating(next);
            }}
          >
            <CalendarDays size={22} />
            <span className="min-w-0 flex-1">
              <span className="studio-kicker">
                {next.plannedDate === runDate
                  ? "Next on your run"
                  : myVisits.length > 1
                    ? "Next visit"
                    : "Your planned visit"}
              </span>
              <strong>{next.store_name}</strong>
              <span>
                {planLabel(next.plannedDate, today)}
                {next.store_code && ` · ${next.store_code}`}
              </span>
            </span>
            <span className="studio-plan-open">
              Open visit <ArrowRight size={16} />
            </span>
          </button>
        )}
        {!plannedDraft && fraLink}
        {loading ? (
          <div role="status" className="studio-empty">
            <Loader2 size={24} className="animate-spin" />
            Opening Audit Studio…
          </div>
        ) : matching.length ? (
          <ul
            aria-label={tab === "draft" ? "Draft audits" : "Completed audits"}
            className="studio-audits"
            aria-busy={busy}
          >
            {matching.map((entry, index) => (
              <AuditRow
                key={entry.audit.id}
                entry={entry}
                planned={entry === plannedDraft}
                featured={featured && index === 0}
                online={online && !!data}
                busy={busy}
                open={open}
                cancel={setCancelling}
              />
            ))}
          </ul>
        ) : (
          !error &&
          !next && (
            <section className="studio-empty">
              {search ? (
                <Search size={26} />
              ) : finishedRun ? (
                <FileCheck2 size={28} />
              ) : (
                <FileText size={28} />
              )}
              <h2 className="studio-display">
                {search
                  ? "No matching audits"
                  : !online
                    ? "No saved copies"
                    : finishedRun
                      ? "No more planned visits"
                      : tab === "draft"
                        ? "No drafts yet"
                        : "No completed audits yet"}
              </h2>
              <p>
                {search
                  ? "Try a different store, auditor or visit date."
                  : !online
                    ? "Open an audit online first to prepare it for offline use."
                    : finishedRun
                      ? "You can find your saved reports in Completed."
                      : tab === "draft"
                        ? "Choose New audit to start a store visit or practise the checks."
                        : "Completed audits and their saved reports will appear here."}
              </p>
              {search && (
                <button className={button} onClick={() => setSearch("")}>
                  Clear search
                </button>
              )}
            </section>
          )
        )}
        {online && data && (
          <footer className="studio-references">
            <span>
              <BookOpen size={16} /> SafetyCulture references
            </span>
            <a href="/api/audit-studio/reference/pdf">PDF</a>
            <a href="/api/audit-studio/reference/docx">Word</a>
          </footer>
        )}
      </div>
      {creating && data && (
        <StartAudit
          data={data}
          runDate={runDate}
          initialStore={typeof creating === "object" ? creating : undefined}
          drafts={drafts.map(d => d.audit)}
          busy={busy}
          online={online}
          error={error}
          close={() => {
            setCreating(false);
            clearError();
          }}
          start={start}
          resume={open}
        />
      )}
      {cancelling && (
        <ConfirmAction
          destructive
          title={`Cancel the audit for ${cancelling.document.site.storeName}?`}
          confirm="Cancel audit"
          cancel="Keep draft"
          onClose={() => setCancelling(undefined)}
          onConfirm={() => {
            setCancelling(undefined);
            cancel(cancelling.id, cancelling.revision);
          }}
        >
          <p>
            {visitLabel(cancelling.document.site.visitDate)} · {cancelling.document.site.auditor}
          </p>
          <p className="mt-2">
            This removes the draft from the list. Saved evidence stays in the archive. Any changes still
            waiting to sync on this device will be lost.
          </p>
        </ConfirmAction>
      )}
    </div>
  );
}
