import type { AuditBundle, SiteDetails } from "../audit-studio/types";
import {
  answerBeforeDeductions,
  effectiveResponse,
  interviewEntries,
  interviewNotes,
  isInterviewDerived,
} from "../audit-studio/staff-interviews";
import { interviewAssessment } from "../audit-studio/interview-practical";
import { managerMarksFor, managerResult } from "../audit-studio/manager-questions";
import { responseNotes } from "../audit-studio/practical-checks";
import {
  captureIssues,
  emptyReview,
  factStatus,
  type FraCapture,
  type FraReview,
  type FraSignOff,
} from "./capture";
import {
  evidenceRoles,
  factFields,
  sources,
  type EvidenceRole,
  type FraFieldId,
  type FraGroup,
} from "./fields";

const fireWords =
  /\b(?:fire|hot works?|combustible\w*|flammable\w*|evacuat\w*|alarm\w*|ignition|extinguish\w*|smoke|escape|sprinkler\w*|arson|emergency (?:lighting|exits?)|assembly point|electrical|pat testing|battery charging)\b/i;
const rolesByCheck: Record<string, EvidenceRole> = {
  site: "premises",
  "site-information": "premises",
  "06.01": "people",
  "06.02": "people",
  "06.03": "people",
  "07.01": "electrical",
  "07.02": "electrical",
  "07.06": "alarm",
  "07.07": "lighting",
  "07.08": "sprinklers",
  "07.10": "extinguishers",
  "15.01": "routes",
  "15.02": "doors",
  "15.03": "doors",
  "15.04": "appendix",
  "15.05": "hazards",
  "15.06": "callPoints",
  "15.07": "lighting",
  "15.08": "people",
  "15.09": "sprinklers",
  "15.10": "alarm",
};
const roleForField: Partial<Record<FraFieldId, EvidenceRole>> = {
  building: "premises",
  training: "people",
  drills: "people",
  alarmService: "alarm",
  fuel: "hazards",
  ignition: "hazards",
  oxygen: "hazards",
  chemicals: "hazards",
  evacuation: "plan",
  controls: "appendix",
};
const groupsByRole: Record<EvidenceRole, FraGroup> = {
  premises: "premises",
  people: "people",
  plan: "escape",
  access: "escape",
  routes: "escape",
  doors: "escape",
  hazards: "hazards",
  appendix: "hazards",
  excluded: "hazards",
  alarm: "systems",
  lighting: "systems",
  sprinklers: "systems",
  smokeControl: "systems",
  extinguishers: "systems",
  callPoints: "systems",
  electrical: "systems",
};
function groupForCheck(id: string): FraGroup {
  if (id === "15.04" || id === "16.03" || id === "16.04") return "hazards";
  if (id === "08.02") return "people";
  return groupsByRole[rolesByCheck[id] || "hazards"];
}
export const labelAnswer = (answer: string | null) =>
  answer === "yes" ? "Yes" : answer === "no" ? "No" : answer === "na" ? "N/A" : "Not answered";

function sourceRows({ audit, template }: AuditBundle) {
  const doc = audit.document;
  return template.sections.flatMap((section) =>
    section.checks.map((q) => {
      // Always use the same effective result as H&S, including a colleague's
      // negative answer overriding a positive answer from the manager.
      const a = effectiveResponse(doc, template, q.id);
      const manager = managerResult(doc, q.id);
      const interviews = interviewNotes(doc, template, q.id);
      const staffMiss = interviewEntries(doc, template, q.id).some(
        ({ prompt, answer }) =>
          prompt.questionId === q.id && interviewAssessment(answer, prompt.id) === "gap",
      );
      const observed = answerBeforeDeductions(doc, template, q.id);
      const independentFailure =
        manager === "no" ||
        a.danger ||
        !a.verified ||
        (!isInterviewDerived(doc, q.id) && observed.answer === "no");
      const staffOnly = staffMiss && !independentFailure;
      const unasked = q.id === "06.03" && !interviewEntries(doc, template, q.id).length;
      const clash = manager === "yes" && staffMiss;
      const decision = managerMarksFor(doc, q.id)
        .map((m) => m.title + " · " + labelAnswer(m.mark))
        .join("\n");
      const notes = [
        responseNotes(a),
        a.naReason,
        a.danger && "Serious danger · " + a.dangerReason,
        decision && "Manager Q&A\n" + decision,
        interviews,
        unasked && "Staff fire questions not asked this visit.",
      ]
        .filter(Boolean)
        .join("\n");
      const direct =
        !!rolesByCheck[q.id] ||
        q.id.startsWith("15.") ||
        a.danger ||
        fireWords.test([notes, a.action.text].join(" ")) ||
        (q.id === "16.03" && !!doc.previousActionReviews?.some((r) => r.kind === "FRA"));
      const context =
        direct ||
        [
          "05.01",
          "05.02",
          "05.03",
          "08.01",
          "08.02",
          "09.02",
          "09.03",
          "10.01",
          "10.02",
          "10.03",
          "11.04",
          "11.10",
          "16.01",
          "16.03",
          "16.04",
        ].includes(q.id);
      const outcome = !a.verified
        ? "Not verified"
        : unasked && !manager && a.answer === "na"
          ? "Not asked"
          : labelAnswer(a.answer);
      return {
        id: q.id,
        title: q.question,
        group: groupForCheck(q.id),
        context,
        direct,
        outcome,
        clash,
        notes,
        staffOnly,
        action: a.action,
        danger: a.danger,
        finding: !staffOnly && (a.answer === "no" || a.danger || !a.verified),
        unverified: !a.verified,
        detail: [
          (staffOnly ? "Training recommendation" : outcome) + " · " + q.question,
          notes,
          clash && "The staff answer differs from the manager’s assessment.",
        ]
          .filter(Boolean)
          .join("\n"),
      };
    }),
  );
}

export function visitSource(b: AuditBundle) {
  const d = b.audit.document;
  const byId = new Map(b.evidence.map((f) => [f.id, f]));
  const rows = sourceRows(b);
  // A missed interview step remains useful evidence. It never sets the FRA
  // judgement or converts a separately verified store check into a defect.
  const recommendations = interviewEntries(d, b.template).flatMap(({ staff, index, prompt, answer }) => {
    if (interviewAssessment(answer, prompt.id) !== "gap") return [];
    const advice =
      prompt.id === "assembly"
        ? "Show staff the current meeting point and check they can identify it."
        : prompt.id === "evacuation"
          ? "Practise the evacuation procedure, including how to help customers leave."
          : "Review this task with the colleague and check their understanding again.";
    return [
      {
        topic: prompt.title,
        questionId: prompt.questionId,
        staff: staff.colleague || "Colleague " + (index + 1),
        explanation: answer.outcome || answer.reply,
        advice,
      },
    ];
  });
  const files = d.evidence.map((ref) => {
    const file = byId.get(ref.id);
    if (
      !file ||
      file.status !== "ready" ||
      file.audit_id !== b.audit.id ||
      ref.questionId !== file.questionId
    )
      throw new Error("An attachment is missing from this completed visit.");
    const text = [ref.caption, ref.location, file.file_name].join(" ");
    const role: EvidenceRole = /\b(?:site|floor|escape|fire|evacuation) plan\b/i.test(text)
      ? "plan"
      : /\bextinguisher/i.test(text)
        ? "extinguishers"
        : /\bcall point/i.test(text)
          ? "callPoints"
          : /\b(?:fire )?alarm(?: panel)?\b/i.test(text)
            ? "alarm"
            : /\b(?:emergency lighting|light switch)\b/i.test(text)
              ? "lighting"
              : /\b(?:storefront|shop front|mall entrance)\b/i.test(text)
                ? "premises"
                : rolesByCheck[ref.questionId] ||
                  (fireWords.test(text) || rows.some((r) => r.id === ref.questionId && r.direct)
                    ? "appendix"
                    : "excluded");
    return { ...ref, name: file.file_name, isPhoto: file.file_type.startsWith("image/"), role };
  });
  return {
    auditId: b.audit.id,
    revision: b.audit.revision,
    storeId: b.audit.store_id,
    site: d.site,
    rows,
    files,
    recommendations,
    previous: (d.previousActionReviews || [])
      .filter((r) => r.kind === "FRA" || fireWords.test(r.title + " " + r.note + " " + r.detail))
      .map(({ id, title, detail, note, date, outcome }) => ({ id, title, detail, note, date, outcome })),
  };
}
export type VisitSource = ReturnType<typeof visitSource>;
export type FraFile = VisitSource["files"][number];
export type FraDraft = {
  id: string;
  revision: number;
  source: VisitSource;
  capture: FraCapture;
  review: FraReview;
  signedOff?: FraSignOff;
};
export function sourceReview(s: VisitSource): FraReview {
  return {
    ...emptyReview(),
    assessor: s.site.auditor,
    assessmentDate: s.site.visitDate,
    actions: s.rows
      .filter((r) => r.action.text.trim())
      .map((row) => ({
        sourceQuestionId: row.id,
        ...row.action,
        priority: "",
        include: row.direct && !row.staffOnly,
      })),
  };
}
export function fileRole(c: FraCapture, f: FraFile): EvidenceRole {
  if (c.roles?.[f.id]) return c.roles[f.id];
  const field = factFields.find((a) => c.facts[a.id]?.evidenceIds.includes(f.id));
  if (!field) return f.role;
  return (
    roleForField[field.id] ||
    (Object.hasOwn(evidenceRoles, field.id) ? (field.id as EvidenceRole) : "appendix")
  );
}
export function factText(c: FraCapture, id: FraFieldId) {
  const f = c.facts[id];
  if (!f) return "";
  const status = factStatus(f);
  const statusText =
    status === "recorded"
      ? ""
      : status === "not-applicable"
        ? "Not applicable"
        : status === "not-verified"
          ? "Not verified"
          : "Not recorded";
  return [
    [statusText, f.value].filter(Boolean).join(" · "),
    ...(status === "recorded" ? f.records || [] : []).map((rec) =>
      [
        rec.location,
        rec.date,
        rec.provider,
        rec.distance && "Travel " + rec.distance + " m",
        rec.width && "Clear width " + rec.width + " mm",
        rec.detail,
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    [status === "recorded" && sources[f.source], f.reference].filter(Boolean).join(" · "),
  ]
    .filter(Boolean)
    .join("\n");
}
export function reviewIssues(d: FraDraft) {
  const issues = captureIssues(d.capture, d.review);
  for (const [i, a] of d.review.actions.entries()) {
    if (
      !a.include &&
      d.source.rows.some((r) => r.id === a.sourceQuestionId && r.direct && !r.staffOnly) &&
      !a.reason?.trim()
    )
      issues.push({
        id: "action-" + i,
        message: "Explain why action " + a.sourceQuestionId + " is excluded.",
      });
  }
  return issues;
}
export const previousLabels = {
  improved: "Improved",
  "not-improved": "Still needs work",
  "not-applicable": "Not applicable",
};
export function siteDetails(site: SiteDetails, group: FraGroup): [string, string][] {
  switch (group) {
    case "premises":
      return [
        ["Address", site.address],
        ["Floors", site.floors],
        ["Floor area", site.area && site.area + " " + site.areaUnit],
        ["Visit restrictions", site.limitations],
        ["Enforcement", site.enforcement],
        ["Previous report", site.previousReport],
      ];
    case "people":
      return [
        ["Manager interviewed", [site.managerName, site.managerRole].filter(Boolean).join(" · ")],
        ["Staff", site.staff],
        ["Maximum staff on site", site.maxStaff],
        ["Young people", site.youngPersons],
        ["Responsibilities", site.responsibilities],
        ["Induction", site.inductionArrangements || ""],
      ];
    case "escape":
      return [
        ["Number of exits", site.exits],
        ["Manager’s meeting point", site.assemblyPoint || ""],
        ["Where to check it", site.assemblyPointEvidence || ""],
        ["Manager’s evacuation procedure", site.evacuationProcedure || ""],
        ["Help getting out", site.evacuationAssistance || ""],
      ];
    case "systems":
      return [["Systems recorded on site", site.systems]];
    case "hazards":
      return [
        ["Local risks", site.localRisks || ""],
        ["Storage and deliveries", site.deliveryControls || ""],
        ["Contractors", site.contractorArrangements || ""],
        ["Cleaning products", site.cleaningProducts || ""],
      ];
  }
}
