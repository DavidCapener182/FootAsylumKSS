import { answerBeforeDeductions, questionEarned, staffDeduction, effectiveResponse, interviewNotes, interviewIssues, isInterviewDerived } from "./staff-interviews";
import { AUDIT_PASS_MARK } from "../audit/thresholds";
import { CORE_SECTIONS, LIFE_SAFETY_IDS } from "./template";
import type { AuditDocument, ScoreResult, SiteDetails, StaffInterviewTarget, StudioTemplate } from "./types";

/** The same point calculation is used in the editor, finalisation and PDF. */
export function scoreAudit(
  template: StudioTemplate,
  document: AuditDocument,
): ScoreResult {
  const warnings: string[] = [],
    pending: string[] = [],
    recommendations: string[] = [];
  const sections = template.sections.map((section) => {
    let earned = 0,
      applicable = 0,
      answered = 0,
      unanswered = 0,
      unverified = 0;
    for (const q of section.checks) {
      const r = effectiveResponse(document, template, q.id);
      if (!r?.answer) {
        unanswered++;
        applicable += q.weight;
        continue;
      }
      answered++;
      if (r.answer === "na") continue;
      applicable += q.weight;
      earned += questionEarned(document, template, q.id, q.weight);
      if (staffDeduction(document, template, q.id, q.weight) > 0) recommendations.push(`${q.id}: go over the missed answer with staff and check again.`);
      if (!r.verified && LIFE_SAFETY_IDS.has(q.id)) unverified += q.weight;
      if (!r.verified && LIFE_SAFETY_IDS.has(q.id))
        pending.push(`${q.id}: safety evidence not verified`);
      // Keep safety findings prominent and require their actions independently of the overall result.
      if (r.danger && q.id !== "15.02" && r.verified)
        warnings.push(`${q.id}: immediate serious danger — ${r.dangerReason}`);
      else if (q.id === "15.01" && r.answer === "no" && r.verified)
        warnings.push("15.01: A required escape route or final exit was obstructed. Check the action taken.");
    }
    const core = CORE_SECTIONS.has(section.page);
    if (core && !unanswered && applicable > 0 && earned * 100 < 70 * applicable)
      recommendations.push(
        `${section.title} is below the 70% target; complete the recorded actions and follow up this section.`,
      );
    return {
      page: section.page,
      title: section.title,
      earned,
      applicable,
      answered,
      unanswered,
      percentage: applicable ? (earned / applicable) * 100 : null,
      core,
      unverified,
    };
  });
  const earned = sections.reduce((n, s) => n + s.earned, 0),
    applicable = sections.reduce((n, s) => n + s.applicable, 0);
  const answered = sections.reduce((n, s) => n + s.answered, 0),
    total = template.sections.reduce((n, s) => n + s.checks.length, 0);
  if (answered < total)
    pending.unshift(`${total - answered} ${total - answered === 1 ? 'check is' : 'checks are'} unanswered.`);
  if (interviewIssues(document, template).some(issue => !document.optionalStaffSampling || (["severity", "outcome"].includes(issue.interviewTarget?.field || "") || issue.message.includes("a stopped demonstration must link"))))
    pending.push("Complete the recorded staff interviews and practical check details.");
  if (!applicable)
    pending.push("No scored checks apply; no percentage can be issued.");
  const revisit = answered === total && applicable > 0 && earned * 100 < AUDIT_PASS_MARK * applicable;
  if (revisit)
    warnings.unshift(`Revisit required. The overall score is below ${AUDIT_PASS_MARK}%.`);
  return {
    earned,
    applicable,
    percentage: applicable ? (earned / applicable) * 100 : null,
    outcome: revisit
      ? "Fail"
      : pending.length
        ? "Pending"
        : warnings.length || recommendations.length
          ? "Pass with recommendations"
          : "Pass",
    reasons: [...warnings, ...pending, ...recommendations],
    answered,
    total,
    sections,
  };
}
export function formatScore(n: number | null) {
  return n === null ? "N/A" : `${n.toFixed(2)}%`;
}

export type ReviewDetail = {
  questionId: string;
  message: string;
  interviewTarget?: StaffInterviewTarget;
  siteField?: keyof SiteDetails;
  checkField?: "note" | "naReason" | "text" | "owner" | "dueDate";
  recommended?: boolean;
};

const sitePrompts = {
  storeName: "Enter the store name.",
  storeCode: "Enter the store code.",
  address: "Add the site address.",
  visitDate: "Choose the visit date.",
  auditor: "Add the auditor’s name.",
  floors: "Record which floors the store uses.",
  exits: "Record the number of fire exits.",
  staff: "Record how many people work at the store.",
  maxStaff: "Record the maximum number of staff on a shift.",
  enforcement: "Record any enforcement visits or notices.",
  systems: "Describe which systems the store or landlord maintains.",
  responsibilities: "Record who is responsible for safety checks.",
};

const actionLabels = { text: "action", owner: "owner", dueDate: "due date" };
const actionList = new Intl.ListFormat("en-GB");

export function reviewDetails(template: StudioTemplate, doc: AuditDocument): ReviewDetail[] {
  const issues: ReviewDetail[] = [];
  const add = (questionId: string, message: string, recommended = false, siteField?: keyof SiteDetails) =>
    issues.push({ questionId, message, recommended, ...(siteField && { siteField }) });
  for (const field of Object.keys(sitePrompts) as Array<keyof typeof sitePrompts>)
    if (!doc.site[field].trim())
      add(
        "site",
        sitePrompts[field],
        !["storeName", "storeCode", "address", "visitDate", "auditor"].includes(field),
        field,
      );
  if (!doc.site.area.trim() && !doc.site.limitations.trim())
    add(
      "site",
      "Record the site area if available.",
      true,
      "area",
    );
  for (const section of template.sections)
    for (const q of section.checks) {
      const r = effectiveResponse(doc, template, q.id);
      if (doc.interviewScoringVersion === "graded-v2" && !isInterviewDerived(doc, q.id) && staffDeduction(doc, template, q.id, q.weight) > 0 && !["yes", "no"].includes(answerBeforeDeductions(doc, template, q.id).answer || "")) add(q.id, "Record what you saw in the store as well as the colleague’s answer.");
      if (!r?.answer) {
        const interview = isInterviewDerived(doc, q.id);
        const prompt = q.id === "05.02" ? (doc.linkInterviewAnswers && doc.optionalStaffSampling ?
          "Ask the manager about deliveries and high shelves, then mark the answer." :
          "Record what staff showed you for the two selected risks, or explain why you didn’t ask.") :
          "Record the interview result or explain why you didn’t ask.";
        add(q.id, interview ? prompt : "Choose Yes, No or N/A.", interview && !!doc.optionalStaffSampling);
        continue;
      }
      if (!r.verified && r.answer !== "no")
        add(
          q.id,
          "Unverified evidence must be recorded as No, not Yes or N/A.",
        );
      if (r.answer === "na" && !r.naReason.trim())
        issues.push({ questionId: q.id, message: "Explain why this check does not apply.", recommended: true, checkField:"naReason" });
      if (r.answer === "no" || staffDeduction(doc, template, q.id, q.weight) > 0) {
        if (!r.note.trim() && !interviewNotes(doc, template, q.id).trim())
          issues.push({ questionId: q.id, message:"Add a note explaining the finding.", checkField:"note" });
        const missing = (["text","owner","dueDate"] as const).filter(field => !r.action[field].trim());
        if (missing.length) {
          const names = missing.length === 1 && missing[0] === "owner" ? "action owner" :
            actionList.format(missing.map(field => actionLabels[field]));
          issues.push({ questionId:q.id, message:`Add the ${names}.`, checkField:missing[0] });
        }
      }
      if (
        r.danger &&
        (r.answer !== "no" ||
          !r.verified ||
          !r.dangerReason.trim() ||
          q.id === "15.02")
      )
        add(
          q.id,
          "Record a serious danger against a verified No and explain the action taken. Record a propped door separately.",
        );
    }
  if (!doc.signOff.auditorSignature)
    add("sign-off", "Add the auditor signature.");
  if (
    (!doc.signOff.representative.trim() ||
      !doc.signOff.representativeSignature) &&
    !doc.signOff.unavailableReason.trim()
  )
    add(
      "sign-off",
      "Add the store representative’s name and signature, or explain why they couldn’t sign.",
      true,
    );
  for(const review of doc.previousActionReviews || []) {
    if(!review.outcome || !review.note.trim()) add("16.03", "Record the outcome and findings for each selected previous action.", review.outcome !== "not-improved");
  }
  return [...issues, ...interviewIssues(doc, template).map(issue => ({...issue, recommended: !(["severity", "outcome"].includes(issue.interviewTarget?.field || "") || issue.message.includes("a stopped demonstration must link"))}))];
}

export function completionIssues(template: StudioTemplate, doc: AuditDocument) {
  return reviewDetails(template, doc).filter(issue => !issue.recommended);
}

export function completionRecommendations(template: StudioTemplate, doc: AuditDocument) {
  return reviewDetails(template, doc).filter(issue => issue.recommended);
}
