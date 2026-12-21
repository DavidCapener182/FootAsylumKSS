"use client";

import { useState } from "react";
import { ArrowUpRight, Check, RotateCcw, X } from "lucide-react";
import type { AuditDocument, SiteDetails, StudioTemplate } from "@/lib/audit-studio/types";
import { effectiveResponse, hasInterviewGap } from "@/lib/audit-studio/staff-interviews";
import { checkLabel } from "@/lib/audit-studio/visit-guide";
import { MANAGER_MARKS } from "@/lib/audit-studio/manager-questions";
import { ConfirmAction } from "./controls";
import type { Navigate } from "./audit-navigation";

export type ManagerCheckProps = {
  doc: AuditDocument;
  template: StudioTemplate;
  readOnly: boolean;
  navigate: Navigate;
  update: (change: (doc: AuditDocument) => AuditDocument) => void;
};

const questions: Partial<Record<keyof SiteDetails, string>> = {
  assemblyPoint: "Did the manager give the right meeting place?",
  evacuationProcedure: "Did the manager explain the right steps to take?",
  highStockControls: "Did the manager explain and show you how to do both tasks safely?",
};

export function ManagerCheck({
  field,
  doc,
  template,
  readOnly,
  navigate,
  update,
}: ManagerCheckProps & { field: keyof SiteDetails }) {
  const [pending, setPending] = useState<"yes" | "no" | null>();
  const id = MANAGER_MARKS[field];
  const question = template.sections.flatMap(s => s.checks).find(q => q.id === id);
  if (!id || !question) return null;
  const check = effectiveResponse(doc, template, id);
  const value = doc.managerMarks?.[field];
  const gap = hasInterviewGap(doc, template, id);
  const open = () => navigate(Number(id.split(".")[0]), `audit-question-${id}`);
  const apply = (next: "yes" | "no" | null) => {
    setPending(undefined);
    update(d => {
      const managerMarks = { ...d.managerMarks };
      if (next) managerMarks[field] = next;
      else delete managerMarks[field];
      return { ...d, managerMarks };
    });
  };
  const mark = (next: "yes" | "no" | null) => {
    if (value === next) return;
    if (value === "no" && (check.danger || Object.values(check.action).some(v => v.trim()))) setPending(next);
    else apply(next);
  };
  const label = questions[field] || checkLabel(question);
  return (
    <fieldset className="studio-manager-mark" id={`manager-check-${field}`} tabIndex={-1}>
      <legend className="sr-only">
        {label} · Check {id}
      </legend>
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="inline-flex items-center gap-1 font-semibold" onClick={open}>
          View check {id}
          <ArrowUpRight size={15} aria-hidden />
        </button>
        {value && !readOnly && (
          <button
            type="button"
            aria-label={`Clear manager mark for ${label}`}
            onClick={() => mark(null)}
            className="inline-flex gap-1 items-center"
          >
            <RotateCcw size={14} />
            Clear
          </button>
        )}
      </div>
      <p>{label}</p>
      <div className="studio-answer">
        {(["yes", "no"] as const).map(option => (
          <button
            key={option}
            type="button"
            data-option={option}
            aria-pressed={value === option}
            disabled={readOnly}
            onClick={() => mark(option)}
          >
            {option === "yes" ? <Check size={17} aria-hidden /> : <X size={17} aria-hidden />}
            {option === "yes" ? "Yes" : "No"}
          </button>
        ))}
      </div>
      {gap ? (
        <small role="status">Check {id} is No because a colleague got this wrong.</small>
      ) : value && value !== check.answer ? (
        <small role="status">Check {id} has a different answer. Open it to check why.</small>
      ) : value === "no" ? (
        <button type="button" onClick={open} className="font-semibold underline">
          Review the action for {id}
        </button>
      ) : (
        value && <small role="status">Yes on check {id}</small>
      )}
      {pending !== undefined && (
        <ConfirmAction
          title={`Change the manager’s mark for ${id}?`}
          cancel="Keep answer"
          confirm={pending === null ? "Clear answer" : "Change answer"}
          onClose={() => setPending(undefined)}
          onConfirm={() => apply(pending)}
        >
          If the check passes, its action will stay out of the report. Any danger warning still needs to be
          reviewed.
        </ConfirmAction>
      )}
    </fieldset>
  );
}
