import { MANAGER_MARKS, managerResult } from "./manager-questions";
import { previousActionResponse } from "./previous-actions";
import { interviewAssessment, practicalDefinition, practicalNotes } from "./interview-practical";
import type { AuditDocument, Response, StaffInterviewAnswer, StaffInterviewTarget, StudioTemplate } from "./types";
import { emptyResponse } from "./template";

// Version-bound mappings: a finding is deducted once at its existing audit check.
const V1 = [
  { id: "assembly", questionId: "06.03", title: "Assembly point", ask: "If there’s a fire, where do you meet outside?" },
  { id: "evacuation", questionId: "06.03", title: "Evacuating the store", ask: "The fire alarm goes off. What do you do, and how do you help customers get out?" },
  { id: "risks", questionId: "05.02", title: "Local risks", ask: "For these two selected risks, explain and show me the controls you would use. Record which two risks you asked about." },
  { id: "handling", questionId: "09.01", title: "Moving stock", ask: "How would you move this safely? When would you use equipment or ask for help?" },
  { id: "product-use", questionId: "10.01", title: "Using a cleaning product", ask: "How would you use this cleaning product safely? What would you wear?" },
  { id: "product-storage", questionId: "10.02", title: "Putting a product away", ask: "Where does this product go when you’ve finished? Show me how you put it away." },
  { id: "coshh", questionId: "10.03", title: "Product safety instructions", ask: "Where can you find the safety instructions for this product? Show me how you check what to wear and where to keep it." },
  { id: "height", questionId: "12.01", title: "Reaching high stock", ask: "How would you get this box down safely? Show me what you’d use and how you’d check it first." },
  { id: "first-aid", questionId: "13.02", title: "Getting first aid", ask: "Someone gets hurt. How do you get help and where is the first aid kit?" },
  { id: "reporting", questionId: "14.01", title: "Reporting an incident", ask: "Someone has an accident or nearly gets hurt. Who do you tell and how do you record it?" },
  { id: "stock-storage", questionId: "09.02", title: "Stacking and storing stock", ask: "Where would you put these boxes? How do you know the shelf and stack are safe?" },
  { id: "deliveries", questionId: "09.03", title: "Receiving a delivery", ask: "A delivery arrives. How do you put it away safely? What if there’s no space?" },
  { id: "spills", questionId: "11.03", title: "Dealing with a spill", ask: "A customer spills a drink here. What do you do? When is it safe to let people walk here again?" },
  { id: "defects", questionId: "12.03", title: "A damaged ladder", ask: "You find a damaged ladder. How do you stop someone using it? How else could you get the stock?" },
  { id: "contractors", questionId: "08.01", title: "A contractor arrives", ask: "Someone arrives to do repairs. How do you check they can start? How do you keep people safe?" },
  { id: "visitors", questionId: "08.02", title: "Signing visitors in and out", ask: "Show me how you record a visitor arriving and leaving. How would you find out who is still inside?" },
  { id: "induction", questionId: "06.01", title: "Starting an unfamiliar task", ask: "You’re asked to do something you haven’t been trained for. What do you do first?" },
  { id: "weekly-checks", questionId: "16.01", title: "Carrying out weekly checks", ask: "Show me how you check this each week. What do you write down if something’s wrong? How do you check it gets fixed?" },
] as const;
export function interviewPrompts(template: StudioTemplate) {
  if (!["hs-update-2026-09-19-v1", "hs-update-2026-09-20-v2", "hs-update-2026-09-20-v3"].includes(template.version)) return [];
  const ids = new Set(template.sections.flatMap(s => s.checks.map(q => q.id)));
  return V1.filter(p => ids.has(p.questionId) && (template.version === "hs-update-2026-09-19-v1" || p.id !== "visitors"));
}
export const emptyInterviewAnswer = (): StaffInterviewAnswer => ({ asked: "", reply: "", assessment: null, outcome: "" });
export function interviewEntries(doc: AuditDocument, template: StudioTemplate, questionId?: string, includeUnasked = false) {
  return (doc.staffInterviews || []).flatMap((staff, index) => interviewPrompts(template)
    .flatMap(prompt => {
      const answer = staff.answers[prompt.id];
      return answer && (includeUnasked || answer.askedThisVisit !== false) && (!questionId || prompt.questionId === questionId || (questionId === "05.02" && answer.sampledRisk)) ? [{ staff, index, prompt, answer }] : [];
    }));
}
export function hasInterviewGap(doc: AuditDocument, template: StudioTemplate, id: string) {
  return interviewEntries(doc, template, id).some(e => interviewAssessment(e.answer, e.prompt.id) === "gap");
}
export function interviewNotes(doc: AuditDocument, template: StudioTemplate, id: string) {
  return interviewEntries(doc, template, id).map(({staff, index, answer, prompt}) => [
    `Staff interview — ${staff.colleague || `Colleague ${index + 1}`}${staff.role ? ` (${staff.role})` : ""}`,
    `Topic: ${prompt.title} · Audit check ${prompt.questionId}${answer.sampledRisk && prompt.questionId !== "05.02" ? " · Also sampled-risk evidence for 05.02" : ""}`,
    `Asked: ${answer.asked || "Not recorded"}`,
    answer.practical && !answer.reply ? "" : `Staff response: ${answer.reply || "Not recorded"}`,
    practicalNotes(answer, prompt.id),
    interviewAssessment(answer, prompt.id) === "gap" && answer.gapSeverity ? `Assessment: ${answer.gapSeverity === "minor" ? "Minor omission" : answer.gapSeverity === "unsafe" ? "Unsafe demonstration" : "Incorrect answer"}` : "",
    `Auditor assessment: ${interviewAssessment(answer, prompt.id) === "understood" ? "Understood" : interviewAssessment(answer, prompt.id) === "gap" ? "Gap identified" : interviewAssessment(answer, prompt.id) === "not-applicable" ? "Not applicable to this colleague" : "Not assessed"}`,
    answer.outcome ? `Outcome / explanation: ${answer.outcome}` : "",
  ].filter(Boolean).join("\n")).join("\n\n");
}
/** Pure knowledge checks are answered by staff evidence, not a separate audit tick.
 * The document marker preserves the interpretation of previously frozen reports.
 */
export const STAFF_UNDERSTANDING_IDS = ["05.02", "06.03"] as const;
export function isInterviewDerived(doc: AuditDocument, id: string) {
  return !!doc.interviewScoringVersion && STAFF_UNDERSTANDING_IDS.some(q => q === id);
}
export function withCurrentInterviewScoring(doc: AuditDocument): AuditDocument {
  return {...doc, interviewScoringVersion: "graded-v2", optionalStaffSampling: true, linkInterviewAnswers: true, staffInterviews: doc.staffInterviews?.map(s => ({...s, answers: Object.fromEntries(Object.entries(s.answers).map(([id, a]) => [id, {...a, ...(a.practical ? {practical: {...a.practical, optionalSampling: true}} : {})}]))}))};
}
function derivedInterviewResponse(doc: AuditDocument, template: StudioTemplate, id: string, r: Response): Response {
  const entries = interviewEntries(doc, template, id);
  if (entries.some(e => interviewAssessment(e.answer, e.prompt.id) === "gap" && (doc.interviewScoringVersion !== "graded-v2" || e.prompt.questionId === id)))
    return {...r, answer: "no", verified: true};
  const manager = managerResult(doc,id);
  if (manager === "no") return {...r, answer:"no", verified:true};
  const relevant = entries.filter(e => {
    const assessment = interviewAssessment(e.answer, e.prompt.id);
    return assessment !== "not-applicable" && (!doc.optionalStaffSampling || !!assessment);
  });
  if (manager === "yes" && !relevant.length) return {...r,answer:"yes",verified:true};
  if (doc.optionalStaffSampling && !relevant.length) return {...r, answer: "na", naReason: r.naReason || "Not asked this visit", verified: true};
  // Skipping a topic is explicit and justified; not asking a colleague never earns Yes.
  if (!relevant.length && r.answer === "na" && r.naReason.trim()) return {...r, verified: true};
  const complete = relevant.length > 0 && relevant.every(e => {
    const a = e.answer;
    if (doc.optionalStaffSampling) return interviewAssessment(a, e.prompt.id) === "understood" || (doc.interviewScoringVersion === "graded-v2" && e.prompt.questionId !== id && interviewAssessment(a, e.prompt.id) === "gap");
    if (!e.staff.colleague.trim() || !e.staff.role.trim() || !a.asked.trim() || (interviewAssessment(a, e.prompt.id) !== "understood" && !(doc.interviewScoringVersion === "graded-v2" && e.prompt.questionId !== id && interviewAssessment(a, e.prompt.id) === "gap"))) return false;
    if (!a.practical) return !!a.reply.trim();
    if (doc.optionalStaffSampling && a.practical.optionalSampling) return true;
    return !!a.practical.context.trim() && !!a.practical.reference.trim() &&
      (practicalDefinition(e.prompt.id, a.practical.version)?.criteria || []).every(c => {
        const check = a.practical!.checks[c.id];
        return check?.result === "met" || (check?.result === "na" && !!check.note.trim()) || (doc.interviewScoringVersion === "graded-v2" && e.prompt.questionId !== id && (check?.result === "gap" || check?.result === "not-observed") && !!check.note.trim());
      });
  });
  // A direct local-risk checklist covers two risks; otherwise use two distinct
  // selected topics. Asking two colleagues the same topic is still one risk.
  const coverage = doc.optionalStaffSampling || id !== "05.02" || relevant.some(e => e.prompt.id === "risks") || new Set(relevant.map(e => e.prompt.id)).size >= 2;
  return {...r, answer: complete && coverage ? "yes" : null, verified: complete && coverage};
}
// Use the same answer in the editor, progress, review, stored projection and
// report. Never copy an automatic Yes into the auditor’s independent answers.
// Unmarking or removing the interview then restores the original check.
export function answerBeforeDeductions(doc: AuditDocument, template: StudioTemplate, id: string): Response {
  const base = previousActionResponse(doc, id, doc.responses[id] || emptyResponse());
  if (base.answer || !base.verified || base.danger || STAFF_UNDERSTANDING_IDS.some(check => check === id)) return base;
  const manager = managerResult(doc,id);
  if (manager) return {...base,answer:manager,verified:true};
  if (!doc.linkInterviewAnswers) return base;
  const understood = interviewEntries(doc, template, id).some(({prompt, answer}) =>
    prompt.questionId === id && interviewAssessment(answer, prompt.id) === "understood"
  );
  return understood ? {...base, answer:"yes", verified:true} : base;
}

export function effectiveResponse(doc: AuditDocument, template: StudioTemplate, id: string): Response {
  const r = answerBeforeDeductions(doc, template, id);
  if (isInterviewDerived(doc, id)) return derivedInterviewResponse(doc, template, id, r);
  if (doc.interviewScoringVersion === "graded-v2") {
    const gap = interviewEntries(doc, template, id).some(e => e.prompt.questionId === id && interviewAssessment(e.answer, e.prompt.id) === "gap");
    // A missed interview answer cannot verify missing store evidence.
    return gap ? {...r, answer: "no"} : r;
  }
  return hasInterviewGap(doc, template, id) ? { ...r, answer: "no", verified: true } : r;
}

/** A deduction applies once per colleague and audit question (not per checklist tick).
 * Linked evidence may satisfy 05.02 coverage but is charged only to its own check.
 */
export function staffDeduction(doc: AuditDocument, template: StudioTemplate, id: string, weight: number): number {
  if (doc.interviewScoringVersion !== "graded-v2") return 0;
  const byStaff = new Map<string, number>();
  for (const e of interviewEntries(doc, template, id)) {
    if (e.prompt.questionId !== id || interviewAssessment(e.answer, e.prompt.id) !== "gap") continue;
    const deduction = e.answer.gapSeverity === "unsafe" ? weight : e.answer.gapSeverity === "minor" ? 0.25 : 0.5;
    byStaff.set(e.staff.id, Math.max(byStaff.get(e.staff.id) || 0, deduction));
  }
  return Math.min(weight, [...byStaff.values()].reduce((n, v) => n + v, 0));
}
export function questionEarned(doc: AuditDocument, template: StudioTemplate, id: string, weight: number): number {
  const r = effectiveResponse(doc, template, id);
  if (doc.interviewScoringVersion !== "graded-v2") return r.answer === "yes" && r.verified ? weight : 0;
  const deduction = staffDeduction(doc, template, id, weight);
  if (isInterviewDerived(doc,id) && managerResult(doc,id) === "no") return 0;
  if (isInterviewDerived(doc, id)) return r.verified && (r.answer === "yes" || r.answer === "no") ? Math.max(0, weight - deduction) : 0;
  // An actual failed or unverified store arrangement can never earn partial credit.
  const base = answerBeforeDeductions(doc, template, id);
  return base.answer === "yes" && base.verified && !base.danger ? Math.max(0, weight - deduction) : 0;
}

export function interviewReportDocument(doc: AuditDocument, template: StudioTemplate): AuditDocument {
  const responses = { ...doc.responses };
  const managerIds = Object.entries(MANAGER_MARKS).filter(([key]) => doc.managerMarks?.[key as keyof typeof MANAGER_MARKS]).map(([,id]) => id);
  for (const id of new Set([...managerIds, ...interviewEntries(doc, template).flatMap(e => [e.prompt.questionId, ...(e.answer.sampledRisk ? ["05.02"] : [])]), ...(doc.interviewScoringVersion ? STAFF_UNDERSTANDING_IDS : []), ...(doc.previousActionReviews?.length ? ["16.03"] : [])])) {
    const r = effectiveResponse(doc, template, id);
    responses[id] = { ...r, note: [r.note, interviewNotes(doc, template, id)].filter(Boolean).join("\n\n") };
  }
  return { ...doc, responses };
}
export function missingGapDetail(doc: AuditDocument, answer: StaffInterviewAnswer | undefined, topicId: string) {
  if (doc.interviewScoringVersion !== "graded-v2" || !answer || interviewAssessment(answer, topicId) !== "gap") return;
  if (!answer.gapSeverity) return "severity";
  if (!answer.outcome.trim()) return "outcome";
}

export function interviewIssues(doc: AuditDocument, template: StudioTemplate) {
  const issues: Array<{questionId: string; message: string; interviewTarget: StaffInterviewTarget}> = [];
  for (const [index, staff] of (doc.staffInterviews || []).entries()) {
    const label = staff.colleague || `Colleague ${index + 1}`;
    let topicId: string | undefined;
    const add = (message: string, field?: StaffInterviewTarget["field"]) => issues.push({questionId: "staff-interviews", message: `${label}: ${message}`, interviewTarget: {staffId: staff.id, topicId, field}});
    const entries = interviewEntries({ ...doc, staffInterviews: [staff] }, template);
    if (!entries.length && doc.optionalStaffSampling) continue;
    if (!staff.colleague.trim() || !staff.role.trim()) add("add their name or initials and job role.");
    if (!entries.length) add("record at least one question or remove the unused colleague.");
    for (const {prompt, answer: a} of entries) {
      topicId = prompt.id;
      const missing = missingGapDetail(doc, a, prompt.id);
      if (missing) add(`${prompt.title}: ${missing === "severity" ? "choose what went wrong" : "explain what the colleague missed"}.`, missing);
      if (a.practical) {
        const definition = practicalDefinition(prompt.id, a.practical.version);
        if (a.practical.optionalSampling && !interviewAssessment(a, prompt.id)) add(`${prompt.title}: assess at least one asked step or reset the topic to Not asked.`);
        if (!a.asked.trim() || (!a.practical.optionalSampling && (!a.practical.context.trim() || !a.practical.reference.trim()))) add(`${prompt.title}: record the question, selected task and verified reference.`);
        for (const c of definition?.criteria || []) {
          const check = a.practical.checks[c.id];
          if (!check?.result && a.practical.optionalSampling) continue;
          if (!check?.result) add(`${prompt.title}: assess “${c.label}”.`);
          else if ((check.result === "gap" || check.result === "na" || check.result === "not-observed") && !check.note.trim()) add(`${prompt.title}: explain the ${check.result === "gap" ? "missed item" : check.result === "not-observed" ? "stopped demonstration" : "N/A"} for “${c.label}”.`);
        }
        if (Object.values(a.practical.checks).some(c => c.result === "not-observed") && interviewAssessment(a, prompt.id) !== "gap") add(`${prompt.title}: a stopped demonstration must link to a recorded gap; otherwise assess the remaining items.`);
        continue;
      }
      if (!a.asked.trim() || !a.assessment) add(`${prompt.title}: record the question asked and your assessment.`);
      if (a.assessment === "not-applicable" ? !a.outcome.trim() : !a.reply.trim())
        add(`${prompt.title}: ${a.assessment === "not-applicable" ? "explain why this does not apply" : "record what the colleague said or demonstrated"}.`);
    }
  }
  return issues;
}

// The atomic save RPC indexes responses/findings from this projection. Keep the
// auditor's source separately so reloads and later corrections never duplicate text
// or erase their original answers. Only the server writes this internal field.
type StoredDocument = AuditDocument & { staffInterviewSourceResponses?: AuditDocument["responses"] };
export function toStoredInterviewDocument(doc: AuditDocument, template: StudioTemplate): StoredDocument {
  if (!doc.staffInterviews?.length && !doc.interviewScoringVersion && !doc.managerMarks && !doc.previousActionReviews?.length) return doc;
  return { ...interviewReportDocument(doc, template), staffInterviewSourceResponses: doc.responses };
}
export function fromStoredInterviewDocument(doc: StoredDocument): AuditDocument {
  const {staffInterviewSourceResponses, ...source} = doc;
  return staffInterviewSourceResponses ? { ...source, responses: staffInterviewSourceResponses } : source;
}
