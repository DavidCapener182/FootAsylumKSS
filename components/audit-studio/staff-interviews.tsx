"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Plus,
  Trash2,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { clientId } from "@/lib/audit-studio/client-id";
import type {
  AuditDocument,
  SiteDetails,
  StaffInterview,
  StaffInterviewTarget,
  StudioTemplate,
} from "@/lib/audit-studio/types";
import {
  interviewTopics,
  planInterviews,
  questionsFor,
  type InterviewPrompt,
} from "@/lib/audit-studio/interview-plan";
import { linkedAnswer } from "@/lib/audit-studio/workspace";
import { interviewAssessment } from "@/lib/audit-studio/interview-practical";
import { missingGapDetail } from "@/lib/audit-studio/staff-interviews";
import { button, ConfirmAction, Field, primary } from "./controls";
import { InterviewTopic } from "./interview-topic";

type Props = {
  inline?: boolean;
  doc: AuditDocument;
  template: StudioTemplate;
  readOnly: boolean;
  frozen: boolean;
  close: () => void;
  update: (change: (doc: AuditDocument) => AuditDocument) => void;
  onManager: (key: keyof SiteDetails, person?: StaffInterviewTarget) => void;
  onQuestion: (id: string, person: StaffInterviewTarget) => void;
  status: string;
  target?: StaffInterviewTarget;
  questionId?: string;
  readOnlyReason: string;
  compare?: () => void;
};

const assessmentLabels = { understood: "Yes", gap: "No", "not-applicable": "N/A" };

function TopicGroup({
  title,
  help,
  topics,
  person,
  open,
}: {
  title: string;
  help?: string;
  topics: InterviewPrompt[];
  person: StaffInterview;
  open: (id: string) => void;
}) {
  if (!topics.length) return null;
  return (
    <section className="studio-topic-group">
      <h3>{title}</h3>
      {help && <p>{help}</p>}
      <ul className="studio-panel studio-topic-list" aria-label={title}>
        {topics.map(p => {
          const answer = person.answers[p.id];
          const result = interviewAssessment(answer, p.id);
          return (
            <li key={p.id}>
              <button id={`staff-topic-${p.id}`} onClick={() => open(p.id)}>
                <span>
                  <small>
                    {p.questionId}
                    {answer?.sampledRisk &&
                      answer.askedThisVisit !== false &&
                      p.questionId !== "05.02" &&
                      " · Also 05.02"}
                  </small>
                  {p.title}
                </span>
                <span data-result={result}>
                  {result
                    ? assessmentLabels[result]
                    : answer?.askedThisVisit === false
                      ? "Excluded"
                      : answer
                        ? "In progress"
                        : "Not asked"}
                </span>
                <ChevronRight size={17} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function StaffInterviews({
  inline,
  doc,
  template,
  readOnly,
  frozen,
  readOnlyReason,
  compare,
  close,
  update,
  onQuestion,
  onManager,
  status,
  target,
  questionId,
}: Props) {
  const saved = doc.staffInterviews || [];
  const staff = frozen ? saved : planInterviews(template, saved);
  const { shared, supporting } = interviewTopics(template);
  const origin = supporting.find(p => p.questionId === questionId);
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      staff.findIndex(s =>
        target?.staffId
          ? s.id === target.staffId
          : !!origin && (s.supportingTopicIds?.includes(origin.id) || !!s.answers[origin.id]),
      ),
    ),
  );
  const index = Math.min(selected, Math.max(0, staff.length - 1));
  const current = staff[index];
  const plan = current && questionsFor(template, current, frozen);
  const questions = plan?.questions ?? [];
  const available = [...questions, ...(plan?.previous || [])];
  const [topicId, setTopicId] = useState<string | undefined>(() => {
    if (target?.topicId) return target.topicId;
    if (!questionId) return;
    const linked = available.filter(p => p.questionId === questionId);
    return (linked.find(p => !interviewAssessment(current.answers[p.id], p.id)) || linked[0])?.id;
  });
  const [remove, setRemove] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const returnedFrom = useRef<string>();
  const topic = available.find(p => p.id === topicId);
  const linked = topic && template.sections.flatMap(s => s.checks).find(q => q.id === topic.questionId);
  const automatic = !!topic && shared.includes(topic);
  const position = topic ? questions.indexOf(topic) : -1;
  const nextTopic = position >= 0 ? questions[position + 1] : undefined;
  const missing = topic && current && !readOnly && missingGapDetail(doc, current.answers[topic.id], topic.id);
  const showMissing = () => {
    const field = document.getElementById(`staff-detail-${missing}`);
    field?.scrollIntoView({ block: "center" });
    field?.querySelector<HTMLElement>("button, textarea")?.focus({ preventScroll: true });
  };
  const assessed = questions.filter(p => interviewAssessment(current.answers[p.id], p.id));
  const resume = questions.find(
    p => !assessed.includes(p) && current.answers[p.id]?.askedThisVisit !== false,
  );
  const name = current?.colleague || `Colleague ${index + 1}`;
  const conflicted = !!compare;

  useEffect(() => {
    if (inline && !topicId && !returnedFrom.current) return;
    const frame = requestAnimationFrame(() => {
      if (!body.current) return;
      // A quick tap can start typing before the interview's opening frame.
      const active = document.activeElement;
      if (active?.matches("input, textarea, select") && body.current.contains(active)) return;
      const field = target?.topicId === topicId && target?.field;
      const element = field
        ? document.getElementById(`staff-detail-${field}`)
        : !topicId && returnedFrom.current
          ? document.getElementById(`staff-topic-${returnedFrom.current}`)
          : null;
      if (element && !conflicted) {
        element.scrollIntoView({ block: field ? "start" : "nearest" });
        const focus = element.matches("button,textarea,input")
          ? element
          : element.querySelector<HTMLElement>("button,textarea,input");
        focus?.focus({ preventScroll: true });
      } else {
        body.current.scrollTop = 0;
        body.current.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [inline, topicId, target, index, conflicted]);

  const changeStaff = (change: (s: StaffInterview) => StaffInterview) =>
    update(d => ({
      ...d,
      staffInterviews: planInterviews(template, d.staffInterviews || []).map(s =>
        s.id === current?.id ? change(s) : s,
      ),
    }));
  const choose = (i: number) => {
    returnedFrom.current = undefined;
    setSelected(i);
  };
  const add = () => {
    const id = clientId();
    update(d =>
      (d.staffInterviews || []).length >= 2
        ? d
        : {
            ...d,
            staffInterviews: planInterviews(template, [
              ...(d.staffInterviews || []),
              { id, colleague: "", role: "", answers: {} },
            ]),
          },
    );
    choose(staff.length);
  };
  const back = () => {
    returnedFrom.current = topicId;
    setTopicId(undefined);
  };
  const finish = () => {
    if (inline) document.getElementById("audit-section-content")?.scrollTo({ top: 0 });
    returnedFrom.current = undefined;
    setTopicId(undefined);
  };

  const overview = (
    <div className="studio-stack">
      {!current && (
        <div className="studio-interview-empty">
          <MessageSquare size={26} aria-hidden />
          <h3>{readOnly ? "No interviews recorded" : "Ask a colleague"}</h3>
          {!readOnly && (
            <p>
              Ask up to two colleagues separately. Write down what each person says, then choose Yes or No.
            </p>
          )}
        </div>
      )}
      <div className={staff.length ? "studio-options" : ""} role="group" aria-label="Choose colleague">
        {staff.map((s, i) => (
          <button key={s.id} aria-pressed={index === i} onClick={() => choose(i)}>
            {s.colleague.trim() || `Colleague ${i + 1}`}
          </button>
        ))}
        {!readOnly && staff.length < 2 && (
          <button
            className={staff.length ? button : `${primary} w-full`}
            disabled={!shared.length}
            onClick={add}
          >
            <Plus size={16} aria-hidden />
            {staff.length ? "Add second colleague" : "Add colleague"}
          </button>
        )}
      </div>
      {!current && !readOnly && (
        <section className="studio-panel studio-interview-guide">
          <h3>Two fire questions for everyone</h3>
          <p>
            <strong>06.03</strong> Assembly point
          </p>
          <p>
            <strong>06.03</strong> Evacuating the store
          </p>
          <h3 className="mt-2">Two more questions</h3>
          <small>
            We pick a different pair at random for each colleague. You’ll see the same pair if you come back
            later.
          </small>
          <button className={button} onClick={() => onManager("assemblyPoint")}>
            {doc.site.assemblyPoint?.trim() && doc.site.evacuationProcedure?.trim()
              ? "See manager’s fire answers"
              : "Go to manager’s fire questions"}
          </button>
        </section>
      )}
      {current && plan && (
        <>
          <section className="studio-panel">
            <div className="studio-field-pair">
              <Field
                label="Colleague name or initials"
                value={current.colleague}
                disabled={readOnly}
                onChange={colleague => changeStaff(s => ({ ...s, colleague }))}
              />
              <Field
                label="Role"
                value={current.role}
                disabled={readOnly}
                onChange={role => changeStaff(s => ({ ...s, role }))}
              />
            </div>
            <div className="studio-interview-count">
              <p>
                {assessed.length} of {questions.length} marked
              </p>
              {!readOnly && (
                <button onClick={() => setRemove(true)} aria-label={`Remove interview with ${name}`}>
                  <Trash2 size={16} /> Remove
                </button>
              )}
            </div>
            {!readOnly && !!questions.length && (
              <button
                className={`${primary} w-full mt-3`}
                onClick={() => setTopicId((resume || questions[0]).id)}
              >
                {!resume
                  ? "Review interview"
                  : assessed.length || current.answers[resume.id]
                    ? "Continue interview"
                    : "Start interview"}
                <ArrowRight size={17} />
              </button>
            )}
            {remove && (
              <ConfirmAction
                title={`Remove ${name}’s interview?`}
                destructive
                confirm="Remove interview"
                cancel="Keep interview"
                onClose={() => setRemove(false)}
                onConfirm={() => {
                  update(d => ({
                    ...d,
                    staffInterviews: planInterviews(template, d.staffInterviews || []).filter(
                      s => s.id !== current.id,
                    ),
                  }));
                  setRemove(false);
                  choose(0);
                }}
              >
                This removes their answers and updates the score for the checks they affect.
              </ConfirmAction>
            )}
          </section>
          <TopicGroup
            title="Fire and evacuation"
            topics={plan.automatic}
            person={current}
            open={setTopicId}
            help={frozen ? undefined : "These two answers fill check 06.03 automatically."}
          />
          <TopicGroup
            title="Two extra questions"
            topics={plan.selected}
            person={current}
            open={setTopicId}
            help={frozen ? undefined : "Mark Yes to fill in the matching check. You can change it later."}
          />
          <TopicGroup
            title={frozen ? "Other recorded answers" : "Earlier answers"}
            topics={plan.previous}
            person={current}
            open={setTopicId}
            help={
              frozen
                ? undefined
                : "Answers saved before the guided interview are still attached to this visit."
            }
          />
        </>
      )}
      {doc.interviewScoringVersion === "graded-v2" && (
        <details className="studio-panel studio-group">
          <summary>
            <span>How interviews affect scores</span>
            <ChevronDown size={17} />
          </summary>
          <div className="studio-group-body space-y-2 leading-6">
            <p>
              Ask without prompting. Missing a small detail costs 0.25 points and a wrong answer costs 0.5.
              Doing something unsafe costs all the points for that check.
            </p>
            <p>
              For each check, only the biggest mistake each person makes counts. A check can’t score below
              zero.
            </p>
          </div>
        </details>
      )}
    </div>
  );
  if (inline && !topic)
    return (
      <div className="studio-interviews studio-interview-page" ref={body} tabIndex={-1}>
        {overview}
      </div>
    );
  const dismiss = inline ? back : close;
  return (
    <Sheet
      open
      onOpenChange={open => {
        if (!open) dismiss();
      }}
    >
      <SheetContent
        className="studio-surface studio-sheet studio-interviews sm:w-[620px]"
        onOpenAutoFocus={event => event.preventDefault()}
      >
        <header className="studio-sheet-header">
          <SheetTitle>{topic?.title || "Staff interviews"}</SheetTitle>
          <SheetDescription>
            {topic
              ? `${position >= 0 ? `${position + 1}/${questions.length} · ` : ""}${name} · ${automatic ? "Fills in" : "Check"} ${topic.questionId}`
              : frozen
                ? "Recorded interview answers"
                : "Four questions each · Up to two colleagues"}
          </SheetDescription>
          {topic && position >= 0 && (
            <div className="studio-interview-track" aria-hidden>
              {questions.map((p, i) => (
                <span
                  key={p.id}
                  data-state={position === i ? "current" : assessed.includes(p) ? "answered" : "unanswered"}
                />
              ))}
            </div>
          )}
        </header>
        <div className="studio-sheet-body" ref={body} tabIndex={-1}>
          {readOnly && (
            <div className="studio-notice mb-3" role="status">
              <p>{readOnlyReason}</p>
              {compare && (
                <button
                  className={`${button} mt-2 w-full`}
                  onClick={() => {
                    if (inline) finish();
                    compare();
                  }}
                >
                  Compare versions
                </button>
              )}
            </div>
          )}
          {topic && current ? (
            <InterviewTopic
              key={topic.id}
              prompt={topic}
              changeStaff={changeStaff}
              answer={current.answers[topic.id]}
              doc={doc}
              template={template}
              readOnly={readOnly}
              onManager={key => onManager(key, { staffId: current.id, topicId: topic.id })}
              onQuestion={() => {
                close();
                onQuestion(topic.questionId, { staffId: current.id, topicId: topic.id });
              }}
            />
          ) : (
            overview
          )}
        </div>
        <footer className="studio-sheet-footer">
          <p role="status" className="studio-interview-status">
            {topic && linked && (
              <strong>
                {linked.id} · {linkedAnswer(template, doc, linked)}
              </strong>
            )}
            <span>{status}</span>
          </p>
          <div className="studio-interview-navigation">
            {topic && (
              <button className={button} onClick={back}>
                <ChevronLeft size={16} />
                All questions
              </button>
            )}
            {!inline && (
              <button className={`${topic ? button : primary} flex-1`} onClick={dismiss}>
                Back to audit
              </button>
            )}
            {topic &&
              (missing ? (
                <button className={primary} onClick={showMissing}>
                  {missing === "severity" ? "Add details" : "Explain No"}
                </button>
              ) : nextTopic ? (
                <button
                  className={primary}
                  onClick={() => setTopicId(nextTopic.id)}
                  aria-label={`Next topic, ${nextTopic.title}`}
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              ) : (
                <button className={primary} onClick={finish}>
                  Done
                </button>
              ))}
          </div>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
