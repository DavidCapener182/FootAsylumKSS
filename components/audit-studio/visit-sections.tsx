"use client";

import { Fragment, type ComponentProps, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Store } from "lucide-react";
import {
  MANAGER_MARKS,
  MANAGER_QUESTION_GROUPS,
  MANAGER_RISK_QUESTIONS,
} from "@/lib/audit-studio/manager-questions";
import { ManagerCheck, type ManagerCheckProps } from "./manager-check";
import type { SiteDetails } from "@/lib/audit-studio/types";
import { AssessmentTerms } from "./assessment-terms";
import { Field, input } from "./controls";

type SiteKey = keyof SiteDetails;
const premises: SiteKey[] = ["floors", "exits", "area", "systems", "enforcement"];
const topics = MANAGER_QUESTION_GROUPS.filter(group => group.questions[0]?.key !== "managerName");

function jumpToGroup(key: string) {
  const group = document.getElementById(`site-${key}`)?.closest("details");
  if (!group) return;
  group.open = true;
  group.querySelector("summary")?.focus({ preventScroll: true });
  const region = group.closest(".studio-scroll");
  if (region) region.scrollTop += group.getBoundingClientRect().top - region.getBoundingClientRect().top - 16;
}

function VisitGroup({
  title,
  fields,
  site,
  marks,
  children,
  startOpen,
}: {
  title: string;
  fields: SiteKey[];
  site: SiteDetails;
  children: ReactNode;
  startOpen?: boolean;
  marks?: ManagerCheckProps["doc"]["managerMarks"];
}) {
  const count = fields.filter(key => site[key]?.trim() || marks?.[key]).length;
  return (
    <details className="studio-panel studio-group" open={startOpen}>
      <summary>
        <span>{title}</span>
        <span className="studio-group-count">
          {count === fields.length && <CheckCircle2 aria-hidden size={16} />}
          {count} / {fields.length}
          <span className="sr-only"> recorded</span>
        </span>
        <ChevronDown aria-hidden size={18} />
      </summary>
      <div className="studio-group-body studio-fields">{children}</div>
    </details>
  );
}

export function VisitSections({
  page,
  doc,
  template,
  update,
  onChange,
  readOnly,
  evidence,
  navigate,
  returnToInterview,
}: ManagerCheckProps & {
  page: number;
  onChange: (field: SiteKey, value: string) => void;
  evidence: (key: string) => ReactNode;
  returnToInterview?: () => void;
}) {
  const site = doc.site;
  const field = (key: SiteKey, label: string, options?: Partial<ComponentProps<typeof Field>>) => (
    <Field
      key={key}
      label={label}
      fieldId={`site-${key}`}
      value={site[key] || ""}
      disabled={readOnly}
      onChange={value => onChange(key, value)}
      {...options}
    />
  );

  if (page === 1)
    return (
      <section className="studio-panel studio-fields">
        <div className="studio-field-pair">
          {field("visitDate", "Visit date", { type: "date", required: true })}
          {field("auditor", "Auditor", { required: true })}
        </div>
        <div className="studio-divider">
          <Store size={17} aria-hidden /> Store details
        </div>
        <div className="studio-store-fields">
          {field("storeName", "Store name", { required: true })}
          {field("storeCode", "Store code", { required: true })}
        </div>
        {field("address", "Site address", { multiline: true, required: true })}
        {field("previousReport", "Previous report (optional)", {
          multiline: true,
          rows: 1,
          placeholder: "Date or report reference",
        })}
        {evidence("site")}
      </section>
    );

  if (page === 2)
    return (
      <section className="studio-panel studio-fields">
        <AssessmentTerms />
        {field("limitations", "Was there anything you couldn’t check? (optional)", {
          multiline: true,
          rows: 3,
          placeholder: "For example, a locked room or a missing record.",
        })}
        {evidence("disclaimer")}
      </section>
    );

  return (
    <section className="studio-stack">
      <div className="studio-panel studio-field-pair">
        {field("managerName", "Store manager’s name", { placeholder: "Full name" })}
        {field("managerRole", "Job title (optional)", { placeholder: "e.g. Store manager" })}
      </div>
      <p className="studio-intro">
        <ClipboardList aria-hidden size={18} />
        <span>
          Write down what the manager says. Choose Yes or No to mark the check shown. Leave it blank if you
          still need to check.
        </span>
      </p>
      <select
        aria-label="Find manager questions"
        className={input}
        value=""
        onChange={event => jumpToGroup(event.target.value)}
      >
        <option value="" disabled>
          Jump to a topic…
        </option>
        {topics.map(group => (
          <option key={group.title} value={group.questions[0].key}>
            {group.title}
          </option>
        ))}
        <option value="floors">Premises and records</option>
      </select>
      {topics.map(group => (
        <VisitGroup
          key={group.title}
          title={group.title}
          site={site}
          marks={doc.managerMarks}
          fields={group.questions.map(q => q.key)}
          startOpen={group.questions[0]?.key === "assemblyPoint"}
        >
          {group.questions.map(({ key, question, hint }) => {
            const id = MANAGER_MARKS[key];
            return (
              <Fragment key={key}>
                {field(key, question, {
                  hint,
                  multiline: !["staff", "maxStaff"].includes(key),
                  ...(group.questions === MANAGER_RISK_QUESTIONS && {
                    rows: 3,
                    placeholder: "Record the manager’s answer",
                  }),
                })}
                {id && (
                  <ManagerCheck
                    field={key}
                    doc={doc}
                    template={template}
                    update={update}
                    readOnly={readOnly}
                    navigate={navigate}
                  />
                )}
              </Fragment>
            );
          })}
          {returnToInterview && (
            <button className="studio-button" onClick={returnToInterview}>
              Return to interview <ChevronRight size={16} aria-hidden />
            </button>
          )}
        </VisitGroup>
      ))}
      <VisitGroup title="Premises and records" fields={premises} site={site}>
        <div className="studio-field-pair">
          {field("floors", "Which floors are used?")}
          {field("exits", "How many fire exits serve the store?")}
        </div>
        <div className="studio-store-fields items-end">
          {field("area", "Approximate floor area")}
          <div className="studio-field">
            <label htmlFor="site-areaUnit">Units</label>
            <select
              id="site-areaUnit"
              value={site.areaUnit}
              onChange={e => onChange("areaUnit", e.target.value)}
              className={input}
              disabled={readOnly}
            >
              <option>m²</option>
              <option>ft²</option>
            </select>
          </div>
        </div>
        {field("systems", "Which systems are maintained by the store or the landlord?", { multiline: true })}
        {field(
          "enforcement",
          "Have there been any enforcement visits, notices or outstanding requirements?",
          {
            multiline: true,
            hint: "Record the details or enter None if there are no known matters.",
          },
        )}
      </VisitGroup>
      <div className="studio-panel studio-visit-evidence">{evidence("site-information")}</div>
    </section>
  );
}
