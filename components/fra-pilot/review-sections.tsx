"use client";
import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, FileText, Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/audit-studio/controls";
import { EvidenceViewer } from "@/components/audit-studio/evidence-viewer";
import { FRA_RISK_MATRIX, FRA_RISK_CONSEQUENCE_ORDER } from "@/lib/fra/risk-rating";
import { visitOccupancy } from "@/lib/fra/occupancy";
import {
  factFields,
  evidenceRoles,
  FRA_GROUPS,
  type EvidenceRole,
  type FraGroup,
} from "@/lib/fra-pilot/fields";
import { factStatus, type FraReview, type FraCapture } from "@/lib/fra-pilot/capture";
import {
  fileRole,
  siteDetails,
  previousLabels,
  reviewIssues,
  type FraDraft,
  type FraFile,
} from "@/lib/fra-pilot/model";
import { CaptureFields } from "./capture-fields";

export const steps = {
  overview: "Review the visit",
  ...FRA_GROUPS,
  photos: "Photos and files",
  actions: "Actions and recommendations",
  decision: "Risk and review dates",
  approval: "Preview and sign off",
};
export type Step = keyof typeof steps;
export const keys = Object.keys(steps) as Step[];
type Jump = (section: Step, id?: string) => void;
type Base = { d: FraDraft };
type Edit = Base & { update: (patch: Partial<FraReview>) => void };
type EvidenceEdit = Base & { setCapture: (capture: FraCapture) => void };
const numberOf = (n: number, label: string) => n + " " + label + (n === 1 ? "" : "s");
function gaps(d: FraDraft) {
  return factFields.filter((f) => ["missing", "not-verified"].includes(factStatus(d.capture.facts[f.id])));
}
export function Overview({ d, jump }: Base & { jump: Jump }) {
  const { source: s } = d;
  const open = gaps(d);
  const nPhotos = s.files.filter((f) => fileRole(d.capture, f) !== "excluded").length;
  const count = s.rows.filter((row) => row.direct && row.finding).length;
  return (
    <>
      <section className="studio-panel fra-stack">
        <p className="studio-kicker">From the completed H&amp;S audit</p>
        <h3>
          {s.site.storeName} · {s.site.storeCode}
        </h3>
        <p className="fra-copy">
          {[s.site.visitDate, s.site.auditor, s.site.address].filter(Boolean).join(" · ")}
        </p>
        <p>
          {numberOf(s.rows.filter((r) => r.direct).length, "check")} and {numberOf(nPhotos, "attachment")}{" "}
          included. The original visit stays unchanged.
        </p>
        <p className="fra-tint">
          {d.signedOff?.issued
            ? "The signed assessment has been saved to the store."
            : d.signedOff
              ? "This earlier signed review is locked."
              : "Check the visit details, add anything missing and decide the risk rating. Signing updates the FRA tracker and saves the signed PDF to this store."}
        </p>
        <a
          className="studio-button"
          href={"/audit-studio?audit=" + s.auditId}
          target="_blank"
          rel="noopener noreferrer"
        >
          View original H&amp;S audit
        </a>
      </section>
      {!d.signedOff && (
        <section className="studio-panel fra-stack">
          <h3>Needs information</h3>
          {open.length ? (
            <>
              <p className="fra-copy">
                Add what you know. If you cannot check something, explain the limitation before signing.
              </p>
              <details className="fra-source">
                <summary>
                  <span>{open.length} details missing or unverified</span>
                  <ChevronDown size={17} />
                </summary>
                {open.map((f) => (
                  <button key={f.id} className="fra-row" onClick={() => jump(f.group, f.id)}>
                    <span>{f.label}</span>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </details>
            </>
          ) : (
            <p>All extra details have a status.</p>
          )}
        </section>
      )}
      <section className="studio-panel fra-stack">
        <h3>{d.signedOff ? "Reviewed findings" : "Needs assessor judgement"}</h3>
        <div>
          <button className="fra-row" onClick={() => jump("actions")}>
            <span>
              {numberOf(count, "check")} to review
              <small>
                {numberOf(s.recommendations.length, "staff recommendation")} ·{" "}
                {numberOf(d.review.actions.filter((a) => a.include).length, "action")}
              </small>
            </span>
            <ChevronRight size={18} />
          </button>
          <button className="fra-row" onClick={() => jump("decision")}>
            <span>
              Risk rating and review date
              <small>
                {d.review.likelihood && d.review.consequence
                  ? FRA_RISK_MATRIX[d.review.likelihood][d.review.consequence]
                  : "Choose the likelihood and potential harm"}
              </small>
            </span>
            <ChevronRight size={18} />
          </button>
        </div>
      </section>
      <section className="studio-panel fra-stack">
        <h3>Review by section</h3>
        <div>
          {keys.slice(1).map((k, i) => {
            const n = open.filter((f) => f.group === k).length;
            return (
              <button className="fra-row" key={k} onClick={() => jump(k)}>
                <b className="fra-step-number">{i + 1}</b>
                <span>
                  {steps[k]}
                  {k in FRA_GROUPS && <small>{n ? n + " missing or unverified" : "Ready"}</small>}
                </span>
                <ChevronRight size={17} />
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}
function CheckRow({ row }: { row: FraDraft["source"]["rows"][number] }) {
  return (
    <details className="fra-source" id={"fra-check-" + row.id}>
      <summary>
        <span>
          {row.id} · {row.title}
        </span>
        <small
          className="fra-tag"
          data-tone={row.staffOnly ? "" : row.finding ? "attention" : row.outcome === "Yes" ? "ready" : ""}
        >
          {row.staffOnly ? "Advice" : row.outcome}
        </small>
        <ChevronDown size={16} />
      </summary>
      <div className="fra-stack">
        {row.staffOnly && (
          <p className="fra-tint">
            Staff training recommendation. The H&amp;S answer remains {row.outcome}. This does not set the FRA
            rating.
          </p>
        )}
        {row.clash && <p>The manager answered correctly. A colleague needs more help.</p>}
        <p className="fra-break">{row.notes || "No further notes from this check."}</p>
        {row.action.text && <p>H&amp;S action · {row.action.text}</p>}
      </div>
    </details>
  );
}
export function Group({ d, group, setCapture }: EvidenceEdit & { group: FraGroup }) {
  const { source: s } = d;
  const site = siteDetails(s.site, group).filter(([, value]) => value);
  const rows = s.rows.filter((r) => r.group === group && r.context);
  const occupancy = visitOccupancy(s.site);
  const fields = factFields.filter((f) => f.group === group);
  return (
    <>
      {!!site.length && (
        <section className="studio-panel fra-stack">
          <h3>Visit details</h3>
          {site.map(([title, value]) => (
            <dl className="fra-definition" key={title}>
              <dt>{title}</dt>
              <dd>{value}</dd>
            </dl>
          ))}
        </section>
      )}
      {group === "people" && (
        <section className="studio-panel fra-stack">
          <h3>Retail occupancy estimates</h3>
          <p className="fra-break">{occupancy || "There is no usable floor area in this visit."}</p>
          <p className="fra-copy">
            Confirm the actual limit and its source under Occupancy limit and people at risk. These estimates
            use the floor area only.
          </p>
        </section>
      )}
      {!!rows.length && (
        <section className="studio-panel fra-stack">
          <h3>Answers from the audit</h3>
          <p className="fra-copy">
            Open a check to read the original notes. A combined answer may need separate details below.
          </p>
          <div>
            {rows.map((r) => (
              <CheckRow key={r.id} row={r} />
            ))}
          </div>
        </section>
      )}
      <section className="studio-panel fra-stack">
        <h3>Fire assessment details</h3>
        <CaptureFields
          fields={fields}
          capture={d.capture}
          onChange={setCapture}
          disabled={!!d.signedOff}
          evidence={s.files}
        />
      </section>
    </>
  );
}
export function Photos({ d, setCapture }: EvidenceEdit) {
  const [file, view] = useState<FraFile>();
  const [filter, setFilter] = useState<"included" | "all">("included");
  const { source: s, capture: c } = d;
  const path = (f: FraFile) => "/api/audit-studio/audits/" + s.auditId + "/evidence/" + f.id;
  const included = s.files.filter((f) => fileRole(c, f) !== "excluded");
  return (
    <>
      <section className="studio-panel fra-stack">
        <h3>
          {included.length} of {s.files.length} attachments included
        </h3>
        <p>
          Photos appear in the report with their location and caption. Attached documents are listed by name
          and can be opened here.
        </p>
        {!!s.files.length && (
          <div className="studio-options">
            {(["included", "all"] as const).map((k) => (
              <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {k === "included" ? "In this FRA" : "All visit files"}
              </button>
            ))}
          </div>
        )}
      </section>
      {(filter === "included" ? included : s.files).map((f) => {
        const linked = factFields.filter((field) => c.facts[field.id]?.evidenceIds.includes(f.id));
        return (
          <article key={f.id} className="studio-panel fra-stack" id={"fra-file-" + f.id}>
            {f.isPhoto ? (
              <button className="fra-image" onClick={() => view(f)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" src={path(f)} alt={f.caption || f.name} />
                <span>View photo</span>
              </button>
            ) : (
              <button className="studio-button" onClick={() => view(f)}>
                <FileText size={18} />
                Open document
              </button>
            )}
            <h3>{f.caption || f.name}</h3>
            <p className="fra-copy">
              {[f.questionId, f.location, f.caption && f.name].filter(Boolean).join(" · ")}
            </p>
            <label>
              Show in report
              <select
                className="studio-input"
                disabled={!!d.signedOff}
                value={fileRole(c, f)}
                onChange={(e) => {
                  const role = e.target.value as EvidenceRole;
                  setCapture({ ...c, roles: { ...c.roles, [f.id]: role } });
                }}
              >
                {Object.entries(evidenceRoles).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {!!linked.length && (
              <p className="fra-copy">
                Linked to {linked.map((a) => a.label).join(", ")}.
                {fileRole(c, f) === "excluded" && " Hidden from this report."}
              </p>
            )}
          </article>
        );
      })}
      {file && (
        <EvidenceViewer
          open
          closeLabel="Back to FRA"
          onOpenChange={(open) => !open && view(undefined)}
          url={path(file)}
          title={file.caption || "Visit attachment"}
          label={file.name}
          downloadName={file.name}
        />
      )}
    </>
  );
}
export function Actions({ d, update, jump }: Edit & { jump: Jump }) {
  const { review: r, source: s } = d;
  const findings = s.rows.filter((row) => row.direct && row.finding);
  const actions = r.actions;
  const [all, showAll] = useState(false);
  const visible = (a: (typeof actions)[number]) =>
    !a.sourceQuestionId ||
    a.include ||
    s.rows.some((row) => row.id === a.sourceQuestionId && row.direct && !row.staffOnly);
  const hidden = actions.filter((a) => !visible(a)).length;
  return (
    <>
      <section className="studio-panel fra-stack">
        <h3>Staff recommendations ({s.recommendations.length})</h3>
        <p className="fra-copy">
          Missed answers are included as training recommendations. They do not automatically change the fire
          risk rating.
        </p>
        {s.recommendations.map((rec, i) => (
          <article className="fra-sample" key={i}>
            <strong>
              {rec.topic} · {rec.staff}
            </strong>
            {rec.explanation && <p>{rec.explanation}</p>}
            <p>{rec.advice}</p>
            <p className="fra-copy">H&amp;S check {rec.questionId}</p>
          </article>
        ))}
      </section>
      <section className="studio-panel fra-stack">
        <h3>Findings to review ({findings.length})</h3>
        <p className="fra-copy">
          Review any separate site problems and unverified checks. Record your decisions in the action plan or
          the risk assessment.
        </p>
        <div>
          {findings.map((row) => (
            <button className="fra-row" key={row.id} onClick={() => jump(row.group, "check-" + row.id)}>
              <span>
                {row.id} · {row.title}
                <small>{row.notes || row.outcome}</small>
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      </section>
      {!!s.previous.length && (
        <section className="studio-panel fra-stack">
          <h3>Previous actions</h3>
          {s.previous.map((a) => (
            <article className="fra-tint" key={a.id}>
              <strong>{a.title}</strong>
              <p>{a.detail}</p>
              <p>
                {a.outcome ? previousLabels[a.outcome] : "Not reviewed"} · {a.note}
              </p>
            </article>
          ))}
        </section>
      )}
      <section className="studio-panel fra-stack">
        <h3>Action plan</h3>
        <p className="fra-copy">
          Check who will do each task and by when. Edits here affect this report only.
        </p>
        {!!hidden && (
          <button className="studio-button" onClick={() => showAll(!all)}>
            {all ? "Hide other actions" : "Show other H&S actions (" + hidden + ")"}
          </button>
        )}
        {!actions.some(visible) && <p>No actions selected yet.</p>}
      </section>
      {actions.map((a, i) => {
        if (!all && !visible(a)) return null;
        const change = (v: Partial<typeof a>) =>
          update({ actions: actions.map((entry, j) => (i === j ? { ...entry, ...v } : entry)) });
        return (
          <fieldset
            key={i}
            className="studio-panel fra-stack"
            id={"fra-action-" + i}
            disabled={!!d.signedOff}
          >
            <h3>{a.sourceQuestionId ? "From check " + a.sourceQuestionId : "Additional FRA action"}</h3>
            {a.sourceQuestionId && (
              <label className="fra-checkbox">
                <input
                  type="checkbox"
                  checked={a.include}
                  onChange={(e) => change({ include: e.target.checked })}
                />
                Include in the action plan
              </label>
            )}
            {a.include ? (
              <>
                <Field
                  label="What needs to be done?"
                  multiline
                  value={a.text}
                  onChange={(text) => change({ text })}
                />
                <Field label="Who will do it?" value={a.owner} onChange={(owner) => change({ owner })} />
                <div className="fra-pair">
                  <label>
                    Priority
                    <select
                      className="studio-input"
                      value={a.priority}
                      onChange={(e) => change({ priority: e.target.value as typeof a.priority })}
                    >
                      <option value="">Choose…</option>
                      {["High", "Medium", "Low"].map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  <Field
                    label="Due date"
                    type="date"
                    value={a.dueDate}
                    onChange={(dueDate) => change({ dueDate })}
                  />
                </div>
              </>
            ) : (
              <>
                <p className="fra-copy">{a.text}</p>
                {visible(a) && (
                  <Field
                    label="Why leave it out?"
                    value={a.reason || ""}
                    maxLength={2000}
                    onChange={(reason) => change({ reason })}
                  />
                )}
              </>
            )}
            {!a.sourceQuestionId && (
              <button
                className="fra-remove"
                onClick={() => update({ actions: actions.filter((_, j) => j !== i) })}
              >
                <Trash2 size={16} />
                Remove action
              </button>
            )}
          </fieldset>
        );
      })}
      {!d.signedOff && actions.length < 150 && (
        <button
          className="studio-button"
          onClick={() =>
            update({
              actions: [
                ...actions,
                { sourceQuestionId: "", text: "", owner: "", priority: "", dueDate: "", include: true },
              ],
            })
          }
        >
          <Plus size={17} />
          Add an action
        </button>
      )}
    </>
  );
}
export function Decision({ d, update }: Edit) {
  const r = d.review;
  const open = gaps(d);
  return (
    <>
      <fieldset disabled={!!d.signedOff} className="studio-panel fra-stack">
        <h3>Fire risk assessor</h3>
        <p className="fra-copy">
          We’ve used the auditor and visit date as a starting point. Confirm who is making this assessment.
        </p>
        <Field
          label="Assessor’s name"
          fieldId="fra-assessor"
          value={r.assessor}
          onChange={(assessor) => update({ assessor })}
        />
        <div className="fra-pair">
          <Field
            label="Assessment date"
            fieldId="fra-assessmentDate"
            type="date"
            value={r.assessmentDate}
            onChange={(assessmentDate) => update({ assessmentDate })}
          />
          <Field
            label="Next review"
            fieldId="fra-reviewDate"
            type="date"
            value={r.reviewDate}
            onChange={(reviewDate) => update({ reviewDate })}
          />
        </div>
        <Field
          label="What would bring the review forward?"
          fieldId="fra-reviewTriggers"
          multiline
          value={r.reviewTriggers}
          onChange={(reviewTriggers) => update({ reviewTriggers })}
        />
      </fieldset>
      <fieldset disabled={!!d.signedOff} className="studio-panel fra-stack">
        <h3>Assessor’s judgement</h3>
        <p className="fra-copy">
          Choose both factors after reviewing the evidence. The H&amp;S score and interview results do not set
          this rating.
        </p>
        <div className="fra-pair">
          <label>
            Likelihood of fire
            <select
              id="fra-likelihood"
              className="studio-input"
              value={r.likelihood}
              onChange={(e) => update({ likelihood: e.target.value as typeof r.likelihood })}
            >
              <option value="">Choose…</option>
              {Object.keys(FRA_RISK_MATRIX).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Potential harm
            <select
              id="fra-consequence"
              className="studio-input"
              value={r.consequence}
              onChange={(e) => update({ consequence: e.target.value as typeof r.consequence })}
            >
              <option value="">Choose…</option>
              {FRA_RISK_CONSEQUENCE_ORDER.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="fra-tint" role="status">
          Overall risk ·{" "}
          <strong>
            {r.likelihood && r.consequence
              ? FRA_RISK_MATRIX[r.likelihood][r.consequence]
              : "Awaiting both choices"}
          </strong>
        </p>
        <Field
          fieldId="fra-rationale"
          label="Why have you chosen this rating?"
          hint="Include significant findings, safeguards and any remaining concerns."
          multiline
          rows={4}
          value={r.rationale}
          onChange={(rationale) => update({ rationale })}
        />
        {!!open.length && (
          <details className="fra-source">
            <summary>
              <span>{open.length} missing or unverified details</span>
              <ChevronDown size={16} />
            </summary>
            <ul>
              {open.map((f) => (
                <li key={f.id}>{f.label}</li>
              ))}
            </ul>
          </details>
        )}
        <Field
          fieldId="fra-reviewLimitations"
          label="Limitations and their effect on this assessment"
          hint="Explain any gaps, including anything you were unable to check."
          multiline
          value={r.limitations}
          onChange={(limitations) => update({ limitations })}
        />
        <label className="fra-checkbox">
          <input
            id="fra-limitationsAccepted"
            type="checkbox"
            checked={r.limitationsAccepted}
            onChange={(e) => update({ limitationsAccepted: e.target.checked })}
          />
          I’ve reviewed the evidence, actions, recommendations and limitations.
        </label>
      </fieldset>
    </>
  );
}
export function ChecksBeforeSigning({ d, jump }: Base & { jump: Jump }) {
  const issues = reviewIssues(d);
  return (
    <section className="studio-panel fra-stack">
      <h3>{issues.length ? "Before you sign" : "Ready to review"}</h3>
      {issues.length ? (
        <>
          <p className="fra-copy">You can preview a draft now. Select a task to finish it.</p>
          <div>
            {issues.map(({ id, message }, i) => {
              const group = id.startsWith("action-")
                ? "actions"
                : factFields.find((f) => f.id === id)?.group || "decision";
              return (
                <button className="fra-row" key={i} onClick={() => jump(group, id)}>
                  <span>{message}</span>
                  <ChevronRight size={17} />
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <p className="fra-row">
          <CheckCircle2 size={20} />
          Open the PDF and check every page before signing.
        </p>
      )}
    </section>
  );
}
