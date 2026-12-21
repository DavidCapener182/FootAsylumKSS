"use client";

import type { StaffInterviewAnswer } from "@/lib/audit-studio/types";
import { interviewAssessment, practicalDefinition } from "@/lib/audit-studio/interview-practical";
import { Field } from "./controls";

type Practical = NonNullable<StaffInterviewAnswer["practical"]>;
const labels = { met: "Correct", gap: "Missed", na: "N/A", "not-observed": "Not demonstrated" };

export function InterviewPractical({
  promptId,
  answer,
  disabled,
  onChange,
}: {
  promptId: string;
  answer: StaffInterviewAnswer;
  disabled: boolean;
  onChange: (check: Practical) => void;
}) {
  const definition = practicalDefinition(promptId);
  const value = answer.practical;
  if (!definition || !value) return null;
  const assessment = interviewAssessment(answer, promptId);
  const assessed = definition.criteria.filter(c => value.checks[c.id]?.result).length;
  const change = (id: string, patch: Partial<Practical["checks"][string]>) =>
    onChange({
      ...value,
      checks: {
        ...value.checks,
        [id]: { ...(value.checks[id] || { result: null, note: "" }), ...patch },
      },
    });
  return (
    <section className="studio-panel studio-practical" id="staff-detail-practical">
      <div className="studio-practical-header">
        <h3>Practical checklist</h3>
        <span>
          {assessed} / {definition.criteria.length}
        </span>
      </div>
      <p className="leading-6 text-[var(--studio-text)]">{definition.guidance}</p>
      <Field
        label={definition.contextLabel}
        value={value.context}
        disabled={disabled}
        onChange={context => onChange({ ...value, context })}
      />
      <Field
        label={definition.referenceLabel}
        value={value.reference}
        multiline
        disabled={disabled}
        onChange={reference => onChange({ ...value, reference })}
      />
      <p className="text-sm leading-6 text-[var(--studio-text)]">
        Tick a step if the colleague got it right. Leave unasked steps blank. Choose “Not demonstrated” if a
        gap stopped the task.
      </p>
      {definition.criteria.map(criterion => {
        const record = value.checks[criterion.id];
        const result = record?.result;
        return (
          <div key={criterion.id} className="studio-practical-item">
            <label className="studio-check-label">
              <input
                type="checkbox"
                disabled={disabled}
                checked={result === "met"}
                onChange={e => change(criterion.id, { result: e.target.checked ? "met" : null })}
              />
              <span>
                {criterion.label}
                <small data-result={result}>{result ? labels[result] : "Not asked"}</small>
              </span>
            </label>
            <div className="studio-options" role="group" aria-label={criterion.label}>
              {(["gap", "na", "not-observed"] as const).map(option => (
                <button
                  key={option}
                  type="button"
                  data-result={option}
                  aria-pressed={result === option}
                  disabled={disabled}
                  onClick={() => change(criterion.id, { result: result === option ? null : option })}
                >
                  {labels[option]}
                </button>
              ))}
            </div>
            {((result && result !== "met") || record?.note) && (
              <Field
                label={
                  result === "gap"
                    ? "What did they miss or do incorrectly?"
                    : result === "na"
                      ? "Why does this not apply?"
                      : result === "not-observed"
                        ? "Which gap stopped the demonstration?"
                        : "Observation note"
                }
                disabled={disabled}
                multiline
                value={record?.note || ""}
                onChange={note => change(criterion.id, { note })}
              />
            )}
          </div>
        );
      })}
      <p role="status" className="studio-assessment-result" data-result={assessment}>
        {assessment === "gap"
          ? "Gap identified. Record its severity below."
          : assessment === "understood"
            ? "Asked steps understood"
            : assessment === "not-applicable"
              ? "Not applicable to this colleague"
              : assessed
                ? "Review the step that stopped the demonstration."
                : "No steps assessed"}
      </p>
    </section>
  );
}
