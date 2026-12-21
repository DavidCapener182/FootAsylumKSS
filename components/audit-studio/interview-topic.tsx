"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, ClipboardList, Pencil } from "lucide-react";
import type {
  AuditDocument,
  SiteDetails,
  StaffInterview,
  StaffInterviewAnswer,
  StudioTemplate,
} from "@/lib/audit-studio/types";
import {
  emptyInterviewAnswer,
  effectiveResponse,
  type interviewPrompts,
  isInterviewDerived,
  questionEarned,
} from "@/lib/audit-studio/staff-interviews";
import {
  practicalNotes,
  practicalDefinition,
  interviewAssessment,
  newPracticalCheck,
} from "@/lib/audit-studio/interview-practical";
import { checkLabel } from "@/lib/audit-studio/visit-guide";
import { interviewReferences, MANAGER_MARKS } from "@/lib/audit-studio/manager-questions";
import { InterviewPractical } from "./interview-practical";
import { ConfirmAction, Field, button, primary } from "./controls";

type Prompt = ReturnType<typeof interviewPrompts>[number];
const severity = [
  ["minor", "Missed a detail", "−0.25 pts"],
  ["incorrect", "Incorrect answer", "−0.5 pts"],
  ["unsafe", "Unsafe demonstration", "All points"],
] as const;

export function InterviewTopic({
  prompt,
  changeStaff,
  answer,
  doc,
  template,
  readOnly,
  onManager,
  onQuestion,
}: {
  prompt: Prompt;
  changeStaff: (change: (staff: StaffInterview) => StaffInterview) => void;
  answer?: StaffInterviewAnswer;
  doc: AuditDocument;
  template: StudioTemplate;
  readOnly: boolean;
  onManager: (key: keyof SiteDetails) => void;
  onQuestion: () => void;
}) {
  const { id, questionId } = prompt;
  const ask = prompt.ask;
  const automatic = isInterviewDerived(doc, questionId);
  const check = template.sections.flatMap(s => s.checks).find(q => q.id === questionId)!;
  const assessment = interviewAssessment(answer, id);
  const definition = practicalDefinition(id);
  const references = interviewReferences(doc.site, prompt);
  const [reference, ...extra] = references;
  const managerMark =
    reference && MANAGER_MARKS[reference.key] === questionId && doc.managerMarks?.[reference.key];
  const recorded = effectiveResponse(doc, template, questionId).answer;
  const active = answer && answer.askedThisVisit !== false;
  const gap = assessment === "gap" && doc.interviewScoringVersion === "graded-v2";
  const excluded = answer?.askedThisVisit === false;
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [confirmChecklist, setConfirmChecklist] = useState(false);
  const change = (patch: Partial<StaffInterviewAnswer>) =>
    changeStaff(staff => ({
      ...staff,
      answers: {
        ...staff.answers,
        [id]: {
          ...(staff.answers[id] || { ...emptyInterviewAnswer(), asked: ask }),
          askedThisVisit: true,
          ...patch,
        },
      },
    }));
  const startChecklist = () => {
    change({ practical: { ...newPracticalCheck(), optionalSampling: true } });
    setConfirmChecklist(false);
  };
  const detailFields = active &&
    (gap || answer.practical || assessment === "not-applicable" || answer.outcome || answer.sampledRisk) && (
      <div className="studio-fields">
        {gap && (
          <fieldset id="staff-detail-severity">
            <legend className="mb-2 font-semibold">What went wrong?</legend>
            <div className="studio-options studio-severity">
              {severity.map(([value, label, deduction]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={answer.gapSeverity === value}
                  disabled={readOnly}
                  data-result="gap"
                  onClick={() => change({ gapSeverity: value })}
                >
                  {label}
                  <small>{deduction}</small>
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-[var(--studio-text)]">
              Choose the most serious issue you saw or heard.
            </p>
          </fieldset>
        )}
        <div id="staff-detail-outcome">
          <Field
            label={
              gap
                ? "What did they miss? (required)"
                : !answer.practical && assessment === "not-applicable"
                  ? "Why does this not apply?"
                  : "Additional notes (optional)"
            }
            value={answer.outcome}
            multiline
            disabled={readOnly}
            required={gap}
            onChange={outcome => change({ outcome })}
          />
        </div>
        {questionId !== "05.02" && answer.sampledRisk && (
          <p className="text-sm text-[var(--studio-text)]">
            This earlier interview also provides evidence for 05.02.
          </p>
        )}
      </div>
    );
  return (
    <div className="studio-stack">
      <section className="studio-panel studio-fields studio-ask-panel">
        <div>
          <div className="studio-ask-header">
            <p className="studio-kicker">Ask the colleague</p>
            {!readOnly && !excluded && (
              <button onClick={() => setEditingPrompt(!editingPrompt)}>
                <Pencil aria-hidden size={14} />
                {editingPrompt ? "Done" : "Edit question"}
              </button>
            )}
          </div>
          {editingPrompt && !readOnly && !excluded ? (
            <Field
              label="Question asked"
              multiline
              value={answer?.asked ?? ask}
              onChange={asked => change({ asked })}
            />
          ) : (
            <p className="studio-ask">{answer?.asked || ask}</p>
          )}
          {reference && (
            <div className="studio-manager-answer">
              <div>
                <strong>Manager’s answer{managerMark && ` · ${managerMark === "yes" ? "Yes" : "No"}`}</strong>
                <button
                  type="button"
                  onClick={() => onManager(reference.key)}
                  aria-label="View manager questions"
                >
                  {reference.answer || readOnly ? "View" : "Add answer"}{" "}
                  <ArrowUpRight size={14} aria-hidden />
                </button>
              </div>
              <p>{reference.answer || (managerMark ? "No written answer" : "Not recorded")}</p>
              {extra
                .filter(r => r.answer)
                .map(r => (
                  <p key={r.key}>
                    <strong>
                      {r.key === "assemblyPointEvidence"
                        ? "Where to check"
                        : r.key === "evacuationAssistance"
                          ? "Help getting out"
                          : "More from the manager"}
                    </strong>
                    {r.answer}
                  </p>
                ))}
            </div>
          )}
        </div>
        <Field
          fieldId="staff-detail-reply"
          label="Colleague’s answer"
          placeholder={readOnly ? "No answer recorded" : "What did they say or show you?"}
          multiline
          rows={2}
          disabled={readOnly || excluded}
          value={answer?.reply || ""}
          onChange={reply => change({ reply })}
        />
        {excluded ? (
          <>
            <details className="studio-extra-details">
              <summary>
                Saved answer · Excluded <ChevronDown size={16} />
              </summary>
              <p className="whitespace-pre-wrap">
                {[practicalNotes(answer, id), answer.outcome].filter(Boolean).join("\n\n")}
              </p>
            </details>
            {!readOnly && (
              <button className={primary} onClick={() => change({})}>
                Include saved answer
              </button>
            )}
          </>
        ) : (
          <>
            {!answer?.practical && (
              <fieldset>
                <legend className="mb-2 font-semibold">Did they answer correctly?</legend>
                <div className="studio-options studio-quick-result">
                  {(
                    [
                      ["understood", "Yes"],
                      ["gap", "No"],
                      ["not-applicable", "N/A"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      type="button"
                      key={value}
                      data-result={value}
                      disabled={readOnly}
                      aria-pressed={assessment === value}
                      onClick={() => change({ assessment: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!assessment && !readOnly && (
                  <p className="mt-2 text-sm text-[var(--studio-text)]">
                    Choose No if they don’t know. Leave blank if you didn’t ask.
                  </p>
                )}
              </fieldset>
            )}
            <p className="studio-question-link">
              {gap
                ? `Check ${questionId} is No, even if someone else answered correctly.`
                : assessment === "not-applicable"
                  ? "N/A applies to this colleague only. It won’t mark the store check N/A."
                  : assessment === "understood" && recorded === "no"
                    ? `Check ${questionId} stays No because another answer or a store check showed a problem.`
                    : automatic
                      ? answer?.practical
                        ? `The steps you tick fill in check ${questionId}.`
                        : `Your choice fills in check ${questionId}.`
                      : assessment === "understood" && recorded !== "yes"
                        ? `Check ${questionId} already has a different answer. Open it below to review it.`
                        : `Yes fills in check ${questionId}. You can change it there if you find a problem.`}
            </p>
            {!answer?.practical && detailFields}
            {definition && !answer?.practical && !readOnly && (
              <button
                className={button}
                onClick={() => (assessment ? setConfirmChecklist(true) : startChecklist())}
              >
                <ClipboardList size={16} aria-hidden />
                Use practical checklist
              </button>
            )}
            {confirmChecklist && (
              <ConfirmAction
                title="Switch to the practical checklist?"
                confirm="Use checklist"
                cancel="Keep assessment"
                onClose={() => setConfirmChecklist(false)}
                onConfirm={startChecklist}
              >
                The colleague’s answer stays here. The steps you mark will determine the result.
              </ConfirmAction>
            )}
            {answer?.practical &&
              !readOnly &&
              !answer.practical.context &&
              !answer.practical.reference &&
              !Object.values(answer.practical.checks).some(step => step.result || step.note) && (
                <button className={button} onClick={() => change({ practical: undefined })}>
                  Use a quick answer
                </button>
              )}
          </>
        )}
        <details className="studio-extra-details">
          <summary>
            Linked audit check {questionId}
            <ChevronDown size={16} />
          </summary>
          <p>{checkLabel(check)}</p>
          <p className="mt-2">
            Current score · {questionEarned(doc, template, questionId, check.weight)} / {check.weight} points
          </p>
        </details>
      </section>
      {active && (
        <>
          {definition && answer.practical && (
            <InterviewPractical
              promptId={id}
              answer={answer}
              disabled={readOnly}
              onChange={practical => change({ practical })}
            />
          )}
          {answer.practical && detailFields}
        </>
      )}
      <button className={button} onClick={onQuestion}>
        View audit check {questionId}
        <ArrowUpRight size={16} />
      </button>
      {!readOnly && active && (
        <button className="studio-exclude" onClick={() => change({ askedThisVisit: false })}>
          Not asked this visit
        </button>
      )}
    </div>
  );
}
