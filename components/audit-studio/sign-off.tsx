"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, ListChecks } from "lucide-react";
import type { AuditDocument, SignOff, StudioTemplate } from "@/lib/audit-studio/types";
import { checkLabel } from "@/lib/audit-studio/visit-guide";
import { visitFindings, visitLabel } from "@/lib/audit-studio/workspace";
import type { Navigate } from "./audit-navigation";
import { Field } from "./controls";
import { Signature } from "./signature";

export function ActionList({
  doc,
  template,
  navigate,
  expanded = false,
}: {
  doc: AuditDocument;
  template: StudioTemplate;
  navigate: Navigate;
  expanded?: boolean;
}) {
  const findings = visitFindings(template, doc);
  if (!findings.length)
    return (
      <p className="studio-intro">
        <ListChecks size={18} />
        No actions recorded on this visit.
      </p>
    );
  return (
    <details className="studio-panel studio-group" open={expanded}>
      <summary>
        <span>Actions from this visit</span>
        <span className="studio-group-count">{findings.length}</span>
        <ChevronDown aria-hidden size={18} />
      </summary>
      <ul className="studio-review-list">
        {findings.map(({ question, response, page }) => {
          const { text, owner, dueDate } = response.action;
          return (
            <li key={question.id}>
              <button onClick={() => navigate(page, `audit-question-${question.id}`)}>
                <span>
                  <small>
                    {question.id} ·{" "}
                    {response.danger
                      ? "Serious danger"
                      : response.verified
                        ? "Finding"
                        : "Unverified evidence"}
                  </small>
                  <strong>{text.trim() || checkLabel(question)}</strong>
                  {text.trim() && owner.trim() && dueDate ? (
                    <small>
                      {owner} · Due {visitLabel(dueDate)}
                    </small>
                  ) : (
                    <small className="studio-missing">
                      {[!text.trim() && "Action", !owner.trim() && "Owner", !dueDate && "Due date"]
                        .filter(Boolean)
                        .join(" · ")}{" "}
                      needed
                    </small>
                  )}
                </span>
                <ChevronRight size={17} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function SignOffSection({
  doc,
  template,
  readOnly,
  navigate,
  update,
  evidence,
}: {
  doc: AuditDocument;
  template: StudioTemplate;
  readOnly: boolean;
  navigate: Navigate;
  update: (change: (doc: AuditDocument) => AuditDocument) => void;
  evidence: (key: string) => ReactNode;
}) {
  const sign = doc.signOff;
  const managerName = doc.site.managerName?.trim();
  const set = (key: keyof SignOff) => (value: string) =>
    update(d => ({ ...d, signOff: { ...d.signOff, [key]: value } }));
  return (
    <section className="studio-stack">
      <ActionList doc={doc} template={template} navigate={navigate} expanded />
      <div id="auditor-signature" tabIndex={-1} className="studio-panel studio-fields">
        <div>
          <p className="studio-kicker">Auditor · Required</p>
          <h3 className="mt-1 text-lg font-semibold">{doc.site.auditor || "Auditor"}</h3>
        </div>
        <Signature
          label="Auditor signature"
          value={sign.auditorSignature}
          disabled={readOnly}
          onChange={set("auditorSignature")}
        />
      </div>
      <div id="store-signature" tabIndex={-1} className="studio-panel studio-fields">
        <div>
          <h3 className="text-base font-semibold">Store acknowledgement</h3>
          <p className="mt-1 leading-6 text-[var(--studio-text)]">
            Ask the store representative to sign or record why they couldn’t.
          </p>
        </div>
        <Field
          label="Store representative name"
          value={sign.representative}
          disabled={readOnly}
          onChange={set("representative")}
        />
        {!readOnly && !sign.representative.trim() && managerName && (
          <button
            type="button"
            className="studio-button w-full whitespace-normal break-words"
            onClick={() => set("representative")(managerName)}
          >
            <span>Use manager’s name · {managerName}</span>
          </button>
        )}
        <Signature
          label="Store representative signature"
          value={sign.representativeSignature}
          disabled={readOnly}
          onChange={set("representativeSignature")}
        />
        {/* Keep this row mounted. Removing a field at the foot of the page
            changes the maximum scroll position between signature strokes. */}
        {(!readOnly || sign.unavailableReason) && (
          <details className="studio-extra-details" open={!!sign.unavailableReason}>
            <summary>
              If the representative can’t sign
              <ChevronDown size={16} aria-hidden />
            </summary>
            <Field
              label="Why couldn’t they sign?"
              value={sign.unavailableReason}
              multiline
              disabled={readOnly || (!!sign.representativeSignature && !sign.unavailableReason)}
              onChange={set("unavailableReason")}
            />
            {sign.representativeSignature && !readOnly && (
              <p className="py-2 text-sm">
                {sign.unavailableReason
                  ? "A signature and a reason are both saved. Check which to keep."
                  : "There’s already a signature. Clear it first if the representative couldn’t sign."}
              </p>
            )}
          </details>
        )}
        {evidence("sign-off")}
      </div>
    </section>
  );
}
