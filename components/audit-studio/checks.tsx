"use client";

import { useState, type ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ClipboardList,
  HelpCircle,
  MessageSquare,
  Minus,
  RotateCcw,
  SlidersHorizontal,
  StickyNote,
  X,
} from "lucide-react";
import type {
  AuditDocument,
  Response as AnswerResponse,
  StudioQuestion,
  StudioSection,
  StudioTemplate,
} from "@/lib/audit-studio/types";
import { type ReviewDetail } from "@/lib/audit-studio/scoring";
import {
  answerBeforeDeductions,
  effectiveResponse,
  hasInterviewGap,
  interviewEntries,
  interviewNotes,
  interviewPrompts,
  isInterviewDerived,
  questionEarned,
  staffDeduction,
} from "@/lib/audit-studio/staff-interviews";
import {
  MANAGER_RISK_QUESTIONS,
  managerReferences,
  managerMarksFor,
  managerResult,
} from "@/lib/audit-studio/manager-questions";
import { planInterviews } from "@/lib/audit-studio/interview-plan";
import { practicalCheckPrompts } from "@/lib/audit-studio/practical-checks";
import { checkLabel } from "@/lib/audit-studio/visit-guide";
import { questionNotesHint } from "@/lib/audit-studio/question-guidance";
import { button, ConfirmAction, Field } from "./controls";
import { SectionHeading, type Navigate } from "./audit-navigation";
import { SuggestedNotes } from "./suggested-notes";
import { PreviousActions } from "./previous-actions";
import type { ScoreResult } from "@/lib/audit-studio/types";
import { interviewResult, linkedAnswer, visitSteps, type checkProgress } from "@/lib/audit-studio/workspace";

type CheckProps = {
  auditId: string;
  doc: AuditDocument;
  template: StudioTemplate;
  readOnly: boolean;
  update: (change: (d: AuditDocument) => AuditDocument) => void;
  answer: (id: string, change: Partial<AnswerResponse>) => void;
  evidence: (id: string, controls?: ReactNode) => ReactNode;
  interviews: (questionId: string) => void;
  navigate: Navigate;
};

const filters = {
  all: "All checks",
  unanswered: "Unanswered",
  findings: "Findings",
  followup: "Missing details",
};

type Filter = keyof typeof filters;

export function Checks({
  active,
  issues,
  score,
  progress,
  ...props
}: CheckProps & {
  active: StudioSection;
  issues: ReviewDetail[];
  score: ScoreResult;
  progress: ReturnType<typeof checkProgress>;
}) {
  // Hold the set stable while an answer is edited. A No must stay visible so
  // the auditor can record the finding, evidence, owner and deadline.
  const [filter, setFilter] = useState<{ name: Filter; ids?: string[] }>({ name: "all" });
  const { template, doc } = props;
  const matches = (name: Filter) =>
    active.checks
      .filter(q => {
        const r = effectiveResponse(doc, template, q.id);
        if (name === "unanswered") return !r.answer;
        if (name === "findings")
          return r.answer === "no" || staffDeduction(doc, template, q.id, q.weight) > 0;
        if (name === "followup") return !!r.answer && issues.some(i => i.questionId === q.id);
        return true;
      })
      .map(q => q.id);
  const apply = (name: Filter) => setFilter({ name, ids: name === "all" ? undefined : matches(name) });
  const shown = active.checks.filter(q => !filter.ids || filter.ids.includes(q.id));
  const assigned = new Set(
    (props.readOnly
      ? doc.staffInterviews || []
      : planInterviews(template, doc.staffInterviews || [])
    ).flatMap(person => person.supportingTopicIds || []),
  );
  const assignedChecks = new Set(
    interviewPrompts(template)
      .filter(p => assigned.has(p.id))
      .map(p => p.questionId as string),
  );
  return (
    <>
      <SectionHeading
        active={active}
        count={visitSteps(template).length}
        score={score}
        progress={progress}
        filter={
          <label className="studio-filter" data-filtered={filter.name !== "all"}>
            <SlidersHorizontal size={15} />
            {filters[filter.name]}
            <ChevronDown size={15} />
            <select
              aria-label="Show checks"
              value={filter.name}
              onChange={e => apply(e.target.value as Filter)}
            >
              {Object.entries(filters).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        }
      />
      {filter.ids && (
        <div className="studio-filter-state">
          <span>
            {shown.length === 0
              ? "No matching checks in this section."
              : `${shown.length} ${shown.length === 1 ? "check" : "checks"} selected`}
          </span>
          {matches(filter.name).join() !== filter.ids.join() && (
            <button onClick={() => apply(filter.name)}>
              <RotateCcw size={14} /> Refresh
            </button>
          )}
          <button onClick={() => apply("all")}>Show all</button>
        </div>
      )}
      <div className="studio-checks">
        {shown.map(q => (
          <QuestionCard
            key={q.id}
            question={q}
            guidance={active.evidence}
            assigned={assignedChecks.has(q.id)}
            {...props}
          />
        ))}
      </div>
    </>
  );
}

function QuestionCard({
  question: q,
  guidance,
  assigned,
  auditId,
  doc,
  template,
  readOnly,
  update,
  answer,
  evidence,
  interviews,
  navigate,
}: CheckProps & {
  question: StudioQuestion;
  guidance: string;
  assigned: boolean;
}) {
  const uid = `audit-question-${q.id}`;
  const r = effectiveResponse(doc, template, q.id);
  const source = doc.responses[q.id];
  const change = (patch: Partial<AnswerResponse>) => answer(q.id, patch);
  const previous = q.id === "16.03" && !!doc.previousActionReviews?.length;
  const derived = isInterviewDerived(doc, q.id);
  const value =
    doc.interviewScoringVersion === "graded-v2"
      ? answerBeforeDeductions(doc, template, q.id).answer
      : r.answer;
  const managerMarks = managerMarksFor(doc, q.id);
  const fromManager = (!source?.answer || derived) && managerMarks.length > 0;
  const fromStaff = !source?.answer && !fromManager && value === "yes" && !derived && !previous;
  const samples = interviewEntries(doc, template, q.id, true);
  const asked = samples.filter(s => s.answer.askedThisVisit !== false);
  const managerOnly = q.id === "05.02" && !asked.length && !!doc.optionalStaffSampling;
  const hasTopic = (derived && !managerOnly) || assigned || samples.length > 0;
  const deduction = staffDeduction(doc, template, q.id, q.weight);
  const gap =
    doc.interviewScoringVersion === "graded-v2" ? deduction > 0 : hasInterviewGap(doc, template, q.id);
  const staffNotes = interviewNotes(doc, template, q.id);
  const finding = r.answer === "no" || deduction > 0;
  const practical = practicalCheckPrompts(template.version, q.id);
  const references = managerReferences(doc.site, q.id);
  const label = managerOnly
    ? "How does the manager handle deliveries and stock on high shelves?"
    : checkLabel(q);
  const note = previous ? source?.note || "" : r.note;
  const noteRequired = finding && !staffNotes && !previous;
  const [noteOpen, setNoteOpen] = useState(!!note);
  const [hintOpen, setHintOpen] = useState(false);
  const [pendingAnswer, setPendingAnswer] = useState<AnswerResponse["answer"]>();
  const showNote = noteOpen || noteRequired || (readOnly && !!note);
  const automatic = previous || derived || managerOnly;
  const applyAnswer = (next: AnswerResponse["answer"]) => {
    if (note) setNoteOpen(true);
    setPendingAnswer(undefined);
    change({ answer: next, verified: true, danger: false, dangerReason: "" });
  };
  const changeAnswer = (next: AnswerResponse["answer"]) => {
    if (value === next) return;
    if (r.danger || (finding && !gap && Object.values(r.action).some(v => v.trim()))) {
      setPendingAnswer(next);
    } else applyAnswer(next);
  };
  return (
    <section
      id={`audit-question-${q.id}`}
      className="studio-check"
      data-answer={r.answer || "blank"}
      aria-labelledby={`${uid}-question`}
      tabIndex={-1}
    >
      {pendingAnswer !== undefined && (
        <ConfirmAction
          title={`Change the answer to ${q.id}?`}
          confirm={pendingAnswer === null ? "Clear answer" : "Change answer"}
          cancel="Keep answer"
          onClose={() => setPendingAnswer(undefined)}
          onConfirm={() => applyAnswer(pendingAnswer)}
        >
          {r.danger && <p className="mb-2">This clears the immediate danger flag and its explanation.</p>}
          {finding && !gap && pendingAnswer !== "no" && (
            <p>
              The follow-up action will be left out of the report. Notes and evidence will stay with the
              check.
            </p>
          )}
        </ConfirmAction>
      )}
      <div className="studio-check-meta">
        <span>{q.id}</span>
        <span>
          {q.weight} {q.weight === 1 ? "point" : "points"}
        </span>
        {!r.verified && r.answer && <strong>Unverified</strong>}
        {r.danger && <strong>Serious danger</strong>}
        {value && !fromStaff && !fromManager && !readOnly && !automatic && !gap && (
          <button
            className="studio-clear"
            aria-label={`Clear answer ${q.id}`}
            onClick={() => changeAnswer(null)}
          >
            <RotateCcw size={13} /> Clear
          </button>
        )}
        <button
          aria-label={`Help for ${q.id}`}
          aria-expanded={hintOpen}
          className="studio-help"
          onClick={() => setHintOpen(!hintOpen)}
        >
          <HelpCircle size={16} />
          Help
        </button>
      </div>
      <h3 id={`${uid}-question`}>{label}</h3>
      {hintOpen && (
        <div className="studio-check-guidance">
          <strong>What to record</strong>
          <p>
            {managerOnly
              ? "Open Store manager Q&A. Ask the manager to explain and show both tasks, then mark the result there."
              : questionNotesHint(template.version, q.id, guidance)}
          </p>
          {label !== q.question && (
            <>
              <strong className="mt-2">Wording in the report</strong>
              <p>{q.question}</p>
            </>
          )}
          <p className="mt-1 text-xs">Photos are optional.</p>
        </div>
      )}
      {q.id === "16.03" && (
        <PreviousActions
          auditId={auditId}
          document={doc}
          disabled={readOnly}
          onChange={reviews => update(d => ({ ...d, previousActionReviews: reviews }))}
        />
      )}
      {managerOnly ? (
        <div className="studio-derived">
          <span>Store manager Q&A · Local risks</span>
          <strong role="status" data-answer={r.answer}>
            {fromManager ? linkedAnswer(template, doc, q) : "Not marked"}
          </strong>
          <p>
            {MANAGER_RISK_QUESTIONS.filter(item => doc.site[item.key]?.trim()).length} of 2 answers recorded.{" "}
            {fromManager
              ? "You marked this check in Store manager Q&A."
              : "Mark the two tasks together in Store manager Q&A. Until then, this check is left out of the score."}
          </p>
          <button className={`${button} w-full`} onClick={() => navigate(3, "site-deliveryControls")}>
            View manager questions
          </button>
        </div>
      ) : automatic ? (
        <div className="studio-derived">
          <span>
            {previous
              ? "From previous actions"
              : fromManager
                ? "From manager and staff"
                : "From staff interviews"}
          </span>
          <strong role="status" data-answer={r.answer}>
            {linkedAnswer(template, doc, q)}
          </strong>
          {managerMarks.length > 0 && (
            <ul className="studio-answer-sources">
              {managerMarks.map(m => (
                <li key={m.key}>
                  <span>
                    Manager{doc.site.managerName && ` · ${doc.site.managerName}`} · {m.title}
                  </span>
                  <b>{m.mark === "yes" ? "Yes" : "No"}</b>
                </li>
              ))}
            </ul>
          )}
          {derived && (
            <>
              {asked.length ? (
                <ul className="studio-answer-sources">
                  {asked.map(({ staff, index, prompt, answer }) => (
                    <li key={`${staff.id}-${prompt.id}`}>
                      <span>
                        {staff.colleague || `Colleague ${index + 1}`} · {prompt.title}
                      </span>
                      <b>{interviewResult([{ staff, index, prompt, answer }])}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  Staff · Not asked
                  {!readOnly && ". Ask where to meet and how to leave the store if there’s a fire."}
                </p>
              )}
              {!readOnly && (
                <button className={`${button} w-full`} onClick={() => interviews(q.id)}>
                  <MessageSquare size={17} />
                  {asked.length ? "Review staff interviews" : "Ask staff questions"}
                </button>
              )}
            </>
          )}
          {derived && !doc.optionalStaffSampling && !readOnly && !asked.length && (
            <button
              className={button}
              onClick={() =>
                change({
                  answer: value === "na" ? null : "na",
                  naReason: value === "na" ? "" : source?.naReason || "",
                  verified: true,
                })
              }
            >
              {value === "na" ? "Include in sampling" : "Not sampled this visit"}
            </button>
          )}
        </div>
      ) : (
        <div className="studio-answer" role="group" aria-labelledby={`${uid}-question`}>
          {(
            [
              ["yes", "Yes", Check],
              ["no", "No", X],
              ["na", "N/A", Minus],
            ] as const
          ).map(([option, label, Icon]) => (
            <button
              type="button"
              key={option}
              data-option={option}
              aria-pressed={r.answer === option}
              disabled={readOnly || gap}
              onClick={() => changeAnswer(option)}
            >
              <Icon size={18} strokeWidth={2.4} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
      {!automatic && !gap && (fromStaff || fromManager) && (
        <p className="studio-autofill">
          <Check size={15} aria-hidden />
          {fromStaff ? "Filled in from Staff interviews" : "Marked in Store manager Q&A"}
        </p>
      )}
      {!automatic && gap && (
        <div className="studio-derived">
          <span>From staff interviews</span>
          <strong data-answer="no" role="status">
            No
          </strong>
          <ul className="studio-answer-sources">
            {managerMarks.map(m => (
              <li key={m.key}>
                <span>Manager{doc.site.managerName && ` · ${doc.site.managerName}`}</span>
                <b>{m.mark === "yes" ? "Yes" : "No"}</b>
              </li>
            ))}
            {asked.map(e => (
              <li key={e.staff.id + "-" + e.prompt.id}>
                <span>
                  {e.staff.colleague || `Colleague ${e.index + 1}`} · {e.prompt.title}
                </span>
                <b>{interviewResult([e])}</b>
              </li>
            ))}
          </ul>
          {!readOnly && doc.interviewScoringVersion === "graded-v2" && (
            <details className="studio-extra-details w-full" open={value !== "yes" && value !== "no"}>
              <summary>
                What did you see in store?
                <ChevronDown size={15} />
              </summary>
              <p>
                Record whether the store has this in place. The staff answer keeps the overall check at No.
              </p>
              <div className="studio-options mt-2">
                <button aria-pressed={value === "yes"} onClick={() => changeAnswer("yes")}>
                  In place
                </button>
                <button aria-pressed={value === "no"} onClick={() => changeAnswer("no")}>
                  Problem found
                </button>
              </div>
            </details>
          )}
        </div>
      )}
      {evidence(
        q.id,
        !readOnly && (
          <button
            className="studio-note-button"
            aria-expanded={showNote}
            onClick={() => {
              if (noteRequired) document.getElementById(`${uid}-note`)?.focus();
              else setNoteOpen(!noteOpen);
            }}
          >
            <StickyNote size={17} />
            {note ? "Note (1)" : "Note"}
          </button>
        ),
      )}
      {(value === "na" || r.answer === "na") && !previous && !(derived && doc.optionalStaffSampling) && (
        <div className="studio-check-extra">
          <Field
            fieldId={`${uid}-naReason`}
            label={derived ? "Why didn’t you ask this question?" : "Why does this not apply?"}
            placeholder="Add a reason for the report"
            value={source?.naReason || ""}
            onChange={naReason => change({ naReason })}
            multiline
            disabled={readOnly}
          />
        </div>
      )}
      {showNote && (
        <div className="studio-check-extra">
          {!automatic && !readOnly && (
            <SuggestedNotes
              version={template.version}
              questionId={q.id}
              answer={value}
              notes={note}
              onChange={note => change({ note })}
            />
          )}
          <Field
            fieldId={`${uid}-note`}
            label={noteRequired ? "Finding (required)" : finding ? "Additional finding notes" : "Notes"}
            value={note}
            required={noteRequired}
            multiline
            rows={3}
            disabled={readOnly}
            placeholder={
              noteRequired ? "What did you find, and where?" : "Record what you checked or observed"
            }
            onChange={note => change({ note })}
          />
        </div>
      )}
      {gap && (
        <div className="studio-gap">
          <AlertCircle size={18} />
          <p>
            {managerResult(doc, q.id) === "yes"
              ? "A colleague’s No takes priority over the manager’s Yes."
              : "A colleague missed part of the answer."}{" "}
            This check earns {questionEarned(doc, template, q.id, q.weight)} of {q.weight} points.
          </p>
        </div>
      )}
      {finding && (
        <Finding response={r} id={q.id} change={change} readOnly={readOnly} derived={gap || previous} />
      )}
      {r.danger && (!finding || !r.verified || q.id === "15.02") && (
        <div className="studio-notice mb-3">
          <p>Review this danger flag. It needs a verified failure on an eligible check.</p>
          {r.dangerReason && <p className="mt-2">{r.dangerReason}</p>}
          {!readOnly && (
            <button className={`${button} mt-3`} onClick={() => change({ danger: false, dangerReason: "" })}>
              Clear danger flag
            </button>
          )}
        </div>
      )}
      {hasTopic && (!derived || readOnly || samples.length > 0) && (
        <div className="studio-interview-row">
          {(!derived || readOnly) && (
            <button onClick={() => interviews(q.id)}>
              <MessageSquare size={16} /> Staff interviews
              <span>· {interviewResult(asked)}</span>
            </button>
          )}
          {samples.length > 0 && (
            <details className="studio-extra-details">
              <summary>
                Interview answers <ChevronDown size={15} />
              </summary>
              {samples.map(({ staff, prompt, answer: sample }) => (
                <div key={`${staff.id}-${prompt.id}`} className="my-3">
                  <p className="font-medium">
                    {staff.colleague || "Colleague"} · {prompt.title}
                  </p>
                  {!readOnly && (
                    <div className="studio-options mt-2">
                      {[true, false].map(included => (
                        <button
                          key={String(included)}
                          aria-pressed={(sample.askedThisVisit !== false) === included}
                          onClick={() =>
                            update(d => ({
                              ...d,
                              staffInterviews: d.staffInterviews?.map(s =>
                                s.id === staff.id
                                  ? {
                                      ...s,
                                      answers: {
                                        ...s.answers,
                                        [prompt.id]: { ...s.answers[prompt.id], askedThisVisit: included },
                                      },
                                    }
                                  : s,
                              ),
                            }))
                          }
                        >
                          {included ? "Asked today" : "Not asked"}
                        </button>
                      ))}
                    </div>
                  )}
                  {sample.askedThisVisit === false && (
                    <p className="mt-2 text-xs">Saved answer excluded from this visit.</p>
                  )}
                </div>
              ))}
              {staffNotes && <p className="whitespace-pre-line pb-3 leading-6">{staffNotes}</p>}
            </details>
          )}
        </div>
      )}
      {!!references.length && (r.answer !== "na" || managerOnly) && (
        <details className="studio-extra-details">
          <summary>
            Manager’s answers <ChevronDown size={15} />
          </summary>
          <p className="mb-3">Compare what the manager told you with the store’s records and what you see.</p>
          <dl className="space-y-3">
            {references.map(ref => (
              <div key={ref.key}>
                <dt className="font-semibold">{ref.question}</dt>
                <dd className="mt-1 whitespace-pre-wrap">{ref.answer || "Not recorded"}</dd>
              </div>
            ))}
          </dl>
          <button
            className="mt-2 min-h-11 font-semibold underline"
            onClick={() => navigate(3, `site-${references[0].key}`)}
          >
            View manager answers
          </button>
        </details>
      )}
      {!derived &&
        practical &&
        (r.answer !== "na" || r.practicalCheck?.checked || r.practicalCheck?.outcome) && (
          <details className="studio-extra-details">
            <summary>
              Practical check {r.practicalCheck?.checked || r.practicalCheck?.outcome ? "· Recorded" : ""}
              <ChevronDown size={15} />
            </summary>
            <div className="space-y-4 pb-4">
              <Field
                label="What did you check?"
                value={r.practicalCheck?.checked || ""}
                hint={practical.checked}
                onChange={checked =>
                  change({ practicalCheck: { checked, outcome: r.practicalCheck?.outcome || "" } })
                }
                multiline
                disabled={readOnly}
              />
              <Field
                label="What was the outcome?"
                value={r.practicalCheck?.outcome || ""}
                hint={practical.outcome}
                onChange={outcome =>
                  change({ practicalCheck: { checked: r.practicalCheck?.checked || "", outcome } })
                }
                multiline
                disabled={readOnly}
              />
            </div>
          </details>
        )}
    </section>
  );
}

function Finding({
  id,
  response: r,
  change,
  readOnly,
  derived,
}: {
  id: string;
  response: AnswerResponse;
  change: (patch: Partial<AnswerResponse>) => void;
  readOnly: boolean;
  derived: boolean;
}) {
  const [confirmUnverified, setConfirmUnverified] = useState(false);
  return (
    <div className="studio-finding">
      <h4>
        <ClipboardList size={18} />
        Follow-up action
      </h4>
      {confirmUnverified && (
        <ConfirmAction
          title="Mark the evidence as unavailable?"
          confirm="Mark unverified"
          cancel="Keep verified"
          onClose={() => setConfirmUnverified(false)}
          onConfirm={() => {
            setConfirmUnverified(false);
            change({ verified: false, danger: false, dangerReason: "" });
          }}
        >
          This clears the immediate danger flag and its explanation. The finding and follow-up action will
          stay on this check.
        </ConfirmAction>
      )}
      {!derived && (
        <label className="studio-check-label">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={!r.verified}
            onChange={e => {
              if (e.target.checked && r.danger) setConfirmUnverified(true);
              else change({ verified: !e.target.checked, danger: false, dangerReason: "" });
            }}
          />
          Evidence unavailable (not verified)
        </label>
      )}
      <Field
        fieldId={`audit-question-${id}-text`}
        label="Action required"
        value={r.action.text}
        multiline
        disabled={readOnly}
        required
        onChange={text => change({ action: { ...r.action, text } })}
      />
      <div className="studio-field-pair">
        <Field
          fieldId={`audit-question-${id}-owner`}
          label="Action owner"
          value={r.action.owner}
          disabled={readOnly}
          required
          onChange={owner => change({ action: { ...r.action, owner } })}
        />
        <Field
          fieldId={`audit-question-${id}-dueDate`}
          label="Due date"
          type="date"
          value={r.action.dueDate}
          disabled={readOnly}
          required
          onChange={dueDate => change({ action: { ...r.action, dueDate } })}
        />
      </div>
      {id !== "15.02" && r.verified && (
        <>
          <label className="studio-check-label">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={r.danger}
              onChange={e => change({ danger: e.target.checked })}
            />
            Immediate serious danger confirmed
          </label>
          {r.danger && (
            <Field
              label="Describe the immediate danger and protective action taken"
              value={r.dangerReason}
              onChange={dangerReason => change({ dangerReason })}
              multiline
              disabled={readOnly}
              required
            />
          )}
        </>
      )}
      {id === "15.02" && (
        <p className="text-sm">
          A propped door loses 4 points. Record what was done to put it right.
        </p>
      )}
      {r.verified && (id === "15.01" || r.danger) && (
        <p className="flex items-start gap-2 text-sm font-semibold text-red-800">
          <AlertTriangle size={17} /> Urgent finding. Record the immediate action taken and who will check it.
        </p>
      )}
    </div>
  );
}
