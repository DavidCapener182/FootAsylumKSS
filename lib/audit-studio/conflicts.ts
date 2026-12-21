import type { AuditDocument, StaffInterview, StudioTemplate } from "./types";
import { factFields, evidenceRoles } from "../fra-pilot/fields";
import { MANAGER_QUESTIONS } from "./manager-questions";
import { interviewPrompts } from "./staff-interviews";
import { interviewAssessment, practicalNotes } from "./interview-practical";
import { responseNotes } from "./practical-checks";
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${stable(v)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}
export function changesBetween(local: AuditDocument, online: AuditDocument, template: StudioTemplate) {
  const differences: Array<{ label: string; local: string; online: string }> = [];
  const add = <T>(label: string, a: T, b: T, display?: (v: T) => string) => {
    if (stable(a) !== stable(b))
      differences.push({
        label,
        local: display ? display(a) : String(a || "Not recorded"),
        online: display ? display(b) : String(b || "Not recorded"),
      });
  };
  for (const key of [...new Set([...Object.keys(local.site), ...Object.keys(online.site)])] as Array<
    keyof AuditDocument["site"]
  >)
    add(key.replace(/([A-Z])/g, " $1"), local.site[key], online.site[key]);
  for (const q of MANAGER_QUESTIONS)
    add(`Manager’s mark · ${q.question}`, local.managerMarks?.[q.key], online.managerMarks?.[q.key], v =>
      v === "yes" ? "Yes" : v === "no" ? "No" : "Not marked",
    );
  for (const q of template.sections.flatMap(s => s.checks))
    add(`${q.id} · ${q.question}`, local.responses[q.id], online.responses[q.id], r =>
      r
        ? `${r.answer || "Unanswered"}${!r.verified ? " / Not verified" : ""}\n${responseNotes(r)}\n${r.naReason ? `N/A reason: ${r.naReason}\n` : ""}${r.danger ? `Serious danger: ${r.dangerReason}\n` : ""}Action: ${r.action.text || "None"}\nOwner: ${r.action.owner || "None"} · Due: ${r.action.dueDate || "None"}`
        : "Unanswered",
    );
  const interviews = (staff: StaffInterview[]) =>
    staff
      .map((person, index) => {
        const name = person.colleague || `Colleague ${index + 1}`;
        const topics = Object.entries(person.answers).map(([id, answer]) => {
          const prompt = interviewPrompts(template).find(p => p.id === id);
          const assessment = interviewAssessment({ ...answer, askedThisVisit: true }, id);
          return [
            [
              prompt?.title || id,
              answer.askedThisVisit === false ? "Excluded" : "Asked",
              assessment?.replaceAll("-", " "),
              answer.sampledRisk && "Sampled risk",
            ]
              .filter(Boolean)
              .join(" · "),
            answer.asked,
            answer.reply,
            practicalNotes(answer, id),
            answer.gapSeverity,
            answer.outcome,
          ]
            .filter(Boolean)
            .join("\n");
        });
        const allocated = person.supportingTopicIds?.map(
          id => interviewPrompts(template).find(p => p.id === id)?.title || id,
        );
        return [
          [name, person.role].filter(Boolean).join(" · "),
          allocated?.length ? `Supporting questions · ${allocated.join(", ")}` : "",
          ...topics,
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n\n") || "No interviews recorded";
  add("Staff interviews", local.staffInterviews || [], online.staffInterviews || [], interviews);
  const localReviews = local.previousActionReviews || [];
  const onlineReviews = online.previousActionReviews || [];
  for (const id of new Set([...localReviews, ...onlineReviews].map(review => review.id))) {
    const a = localReviews.find(review => review.id === id);
    const b = onlineReviews.find(review => review.id === id);
    add(`Previous action · ${a?.title || b?.title}`, a, b, review =>
      review
        ? [review.kind, review.date, review.outcome?.replaceAll("-", " ") || "Not checked", review.note]
            .filter(Boolean)
            .join(" · ")
        : "Not selected",
    );
  }
  for (const id of new Set([...local.evidence, ...online.evidence].map(e => e.id)))
    add(
      `Attachment ${id.slice(0, 8)}`,
      local.evidence.find(e => e.id === id),
      online.evidence.find(e => e.id === id),
      e =>
        e
          ? `${e.questionId} · ${e.caption || "No caption"} · ${e.location || "No location"}`
          : "Not attached",
    );
  for (const field of factFields)
    add("Fire assessment · " + field.label, local.fraCapture?.facts[field.id], online.fraCapture?.facts[field.id], f =>
      f ? [f.state, f.value, f.source, f.reference, ...(f.records || []).map(row => Object.values(row).filter(Boolean).join(" · ")), ...f.evidenceIds.map(id => id.slice(0, 8))].filter(Boolean).join("\n") : "Not recorded",
    );
  for (const id of new Set([...Object.keys(local.fraCapture?.roles || {}), ...Object.keys(online.fraCapture?.roles || {})]))
    add("FRA attachment " + id.slice(0, 8), local.fraCapture?.roles?.[id], online.fraCapture?.roles?.[id], role => role ? evidenceRoles[role] : "Automatic");
  add("Store representative", local.signOff.representative, online.signOff.representative);
  add("Acknowledgement unavailable", local.signOff.unavailableReason, online.signOff.unavailableReason);
  for (const key of ["auditorSignature", "representativeSignature"] as const)
    if (local.signOff[key] !== online.signOff[key])
      differences.push({
        label: key === "auditorSignature" ? "Auditor signature" : "Store signature",
        local: local.signOff[key] ? "Signature present" : "No signature",
        online: online.signOff[key] ? "Different signature present" : "No signature",
      });
  return differences;
}
