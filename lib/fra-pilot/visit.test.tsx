import React from "react";
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { VisitReport } from "@/components/fra-pilot/report";
import { visitOccupancy } from "../fra/occupancy";
import { emptyDocument, emptyResponse, TEMPLATE } from "../audit-studio/template";
import { withCurrentInterviewScoring, toStoredInterviewDocument } from "../audit-studio/staff-interviews";
import { newPracticalCheck, practicalDefinition } from "../audit-studio/interview-practical";
import { scoreAudit, completionIssues } from "../audit-studio/scoring";
import { validateDocument } from "../audit-studio/validation";
import type { AuditBundle, StaffInterviewAnswer } from "../audit-studio/types";
import {
  emptyCapture,
  emptyFact,
  emptyRecord,
  fraCaptureSchema,
  remapCapture,
  removeFraFile,
  referencedFiles,
} from "./capture";
import { sourceReview, visitSource, reviewIssues, fileRole, type FraDraft } from "./model";
import { draftFromRow, validateEdit } from "./server";

function fixture(): AuditBundle {
  const document = withCurrentInterviewScoring(
    emptyDocument({
      storeName: "Example",
      storeCode: "DEMO",
      address: "Sample address",
      visitDate: "2027-01-05",
      auditor: "Test assessor",
      area: "6,000",
      areaUnit: "ft²",
      assemblyPoint: "Point B",
      evacuationProcedure: "Leave by a safe exit.",
    }),
  );
  document.purpose = "store";
  document.managerMarks = { assemblyPoint: "yes", evacuationProcedure: "yes", highStockControls: "yes" };
  document.fraCapture = emptyCapture();
  for (const q of TEMPLATE.sections.flatMap((s) => s.checks))
    document.responses[q.id] = { ...emptyResponse(), answer: "yes" };
  return {
    audit: {
      id: randomUUID(),
      store_id: randomUUID(),
      status: "completed",
      revision: 8,
      created_by: randomUUID(),
      created_at: "",
      updated_at: "",
      completed_at: "2027-01-05",
      parent_id: null,
      result: null,
      pdf_path: "sealed.pdf",
      pdf_sha256: "sealed",
      report_error: null,
      template_version: TEMPLATE.version,
      document,
    },
    template: TEMPLATE,
    evidence: [],
  };
}
function staff(reply: Partial<StaffInterviewAnswer> = {}, topic = "assembly") {
  return {
    id: randomUUID(),
    colleague: "AB",
    role: "Sales",
    answers: {
      [topic]: {
        asked: "Where do you meet?",
        reply: "Unsure",
        outcome: "Revisit the instructions",
        assessment: "gap" as const,
        gapSeverity: "incorrect" as const,
        ...reply,
      },
    },
  };
}
function attachment(b: AuditBundle, questionId: string, caption: string, type = "image/jpeg") {
  const ref = { id: randomUUID(), questionId, caption, location: "Rear room" };
  b.audit.document.evidence.push(ref);
  b.evidence.push({
    ...ref,
    audit_id: b.audit.id,
    status: "ready",
    file_name: "file",
    file_type: type,
    file_size: 80,
    created_at: "",
    source_path: "original",
    render_path: "photo",
    sha256: "test",
  });
  return ref;
}
function draft(b: AuditBundle) {
  const source = visitSource(b);
  return {
    id: randomUUID(),
    source,
    revision: 1,
    capture: b.audit.document.fraCapture!,
    review: sourceReview(source),
  } as FraDraft;
}
function render(d: FraDraft) {
  return renderToStaticMarkup(<VisitReport draft={d} />);
}
function stored(source_snapshot: AuditBundle) {
  const { audit } = source_snapshot;
  return {
    id: randomUUID(),
    store_id: audit.store_id,
    revision: 1,
    source_audit_id: audit.id,
    source_revision: audit.revision,
    source_snapshot,
    capture: audit.document.fraCapture,
    review: {},
  };
}

describe("Completed H&S visit to FRA", () => {
  it("retains an incorrect answer over a manager and colleague Yes, as a recommendation only", () => {
    const b = fixture(),
      doc = b.audit.document;
    doc.staffInterviews = [staff({ assessment: "understood", reply: "Point B" }), staff()];
    doc.responses["06.03"].action = {
      text: "Show the location",
      owner: "Duty manager",
      dueDate: "2027-01-07",
    };
    const d = draft(b);
    expect(d.source.rows.find((r) => r.id === "06.03")).toMatchObject({
      outcome: "No",
      clash: true,
      staffOnly: true,
      finding: false,
    });
    expect(d.source.recommendations).toMatchObject([
      { topic: "Assembly point", questionId: "06.03", staff: "AB" },
    ]);
    expect(d.source.rows.some((r) => r.finding)).toBe(false);
    expect(d.review).toMatchObject({
      likelihood: "",
      consequence: "",
      actions: [{ include: false, sourceQuestionId: "06.03" }],
    });
    expect(reviewIssues(d).some((i) => i.id.startsWith("action"))).toBe(false);
    const html = render(d);
    expect(html).toContain("Staff Training Recommendations");
    expect(html).toContain("Show the location");
    expect(html).toContain("Awaiting assessor judgement");
    expect(html).not.toMatch(/class="[^"]+ chosen"/);
    expect(html.slice(html.indexOf('id="report"'), html.indexOf('id="checks"'))).not.toContain("Unsure");
  });
  it("separates practical interview gaps from independently observed problems", () => {
    const b = fixture(),
      doc = b.audit.document;
    const practical = newPracticalCheck();
    practical.checks[practicalDefinition("evacuation")!.criteria[0].id] = {
      result: "gap",
      note: "Unable to explain.",
    };
    doc.staffInterviews = [staff({ assessment: null, practical }, "evacuation"), staff({}, "first-aid")];
    for (const id of ["13.02", "15.01"])
      doc.responses[id] = {
        ...emptyResponse(),
        answer: "no",
        note: "Separate observation",
        action: { text: "Correct it", owner: "Manager", dueDate: "2027-01-06" },
      };
    const d = draft(b);
    expect(d.source.recommendations.map((r) => r.questionId)).toEqual(["06.03", "13.02"]);
    expect(d.source.rows.filter((r) => r.finding).map((r) => r.id)).toEqual(["13.02", "15.01"]);
    expect(d.review.actions.find((a) => a.sourceQuestionId === "15.01")?.include).toBe(true);
    doc.managerMarks!.assemblyPoint = "no";
    expect(visitSource(b).rows.find((r) => r.id === "06.03")?.finding).toBe(true);
  });
  it("never treats a skipped or unassessed interview as an incorrect answer", () => {
    const b = fixture();
    b.audit.document.staffInterviews = [
      staff({ askedThisVisit: false }),
      staff({ assessment: "not-applicable" }),
    ];
    expect(visitSource(b).recommendations).toEqual([]);
    b.audit.document.staffInterviews = [];
    b.audit.document.managerMarks = {};
    expect(visitSource(b).rows.find((r) => r.id === "06.03")).toMatchObject({
      outcome: "Not asked",
      finding: false,
    });
  });
  it("keeps scoring and completion independent of incomplete FRA fields", () => {
    const b = fixture(),
      doc = b.audit.document;
    const before = scoreAudit(TEMPLATE, doc),
      issues = completionIssues(TEMPLATE, doc);
    doc.fraCapture!.facts.sprinklers = { ...emptyFact(), state: "not-verified", value: "Plant room locked." };
    expect(scoreAudit(TEMPLATE, doc)).toEqual(before);
    expect(completionIssues(TEMPLATE, doc)).toEqual(issues);
    expect(render(draft(b))).toContain("Not verified · Plant room locked.");
    expect(render(draft(b))).not.toContain("permitted open and free access");
    expect(reviewIssues(draft(b)).map((i) => i.id)).toEqual(
      expect.arrayContaining([
        "jurisdiction",
        "type",
        "reviewDate",
        "reviewLimitations",
        "likelihood",
        "consequence",
      ]),
    );
  });
  it("distinguishes access restrictions from the assessor's limitations and hides unverified service records", () => {
    const b = fixture(),
      facts = b.audit.document.fraCapture!.facts;
    facts.limitations = { ...emptyFact(), state: "not-verified" };
    facts.extinguishers = {
      ...emptyFact(),
      value: "Records unavailable",
      state: "not-verified",
      records: [{ ...emptyRecord(), detail: "Withdrawn servicing note" }],
    };
    const ids = reviewIssues(draft(b)).map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["limitations", "reviewLimitations"]));
    expect(ids).not.toContain("extinguishers");
    expect(render(draft(b))).not.toContain("Withdrawn servicing note");
    facts.extinguishers.state = "recorded";
    expect(reviewIssues(draft(b)).map((i) => i.id)).toContain("extinguishers");
    expect(render(draft(b))).toContain("Withdrawn servicing note");
  });
  it("normalises the stored interview projection to the same source as a retry repair", () => {
    const b = fixture();
    b.audit.document.staffInterviews = [staff()];
    attachment(b, "15.01", "Exit");
    const direct = visitSource(b);
    b.audit.document = toStoredInterviewDocument(b.audit.document, b.template);
    const db = JSON.parse(JSON.stringify(stored(b)));
    db.source_snapshot.evidence[0].question_id = "15.01";
    delete db.source_snapshot.evidence[0].questionId;
    expect(draftFromRow(db).draft.source).toEqual(direct);
    expect(() => draftFromRow({ ...db, source_revision: 7 })).toThrow();
    expect(() => draftFromRow({ ...db, store_id: randomUUID() })).toThrow();
    expect(() => draftFromRow({ ...db, source_audit_id: randomUUID() })).toThrow();
    db.source_snapshot.audit.document.purpose = "practice";
    expect(() => draftFromRow(db)).toThrow();
  });
  it("keeps all included photos, captions and documents, drops removed photos and allows changing placement", () => {
    const b = fixture();
    const panel = attachment(b, "15.10", "Alarm panel");
    const other = attachment(b, "11.03", "Staff room floor");
    attachment(b, "07.07", "Lighting certificate", "application/pdf");
    for (let i = 1; i <= 8; i++) attachment(b, "15.02", "Closer " + i);
    attachment(b, "15.01", "Removed");
    b.audit.document.evidence.pop();
    const d = draft(b),
      html = render(d);
    expect(fileRole(d.capture, d.source.files[0])).toBe("alarm");
    expect(html.match(/<img src="\/evidence\//g)).toHaveLength(9);
    expect(html).toContain("Lighting certificate");
    expect(html).toContain("Closer 8");
    expect(html).not.toContain("Staff room floor");
    expect(html).not.toContain("Removed");
    d.capture.roles = { [panel.id]: "excluded", [other.id]: "routes" };
    expect(render(d)).toContain("Staff room floor");
    expect(render(d)).not.toContain("/evidence/" + panel.id);
    b.evidence[0].status = "pending";
    expect(() => visitSource(b)).toThrow();
    b.evidence[0].status = "ready";
    b.evidence[0].audit_id = randomUUID();
    expect(() => visitSource(b)).toThrow();
  });
  it("rejects unowned evidence, remaps a revised visit and clears deleted links", () => {
    const b = fixture(),
      doc = b.audit.document,
      c = doc.fraCapture!;
    const ref = attachment(b, "15.01", "Exit");
    c.roles = { [ref.id]: "routes" };
    c.facts.routes = { ...emptyFact(), evidenceIds: [ref.id] };
    const revised = randomUUID();
    const mapped = remapCapture(c, new Map([[ref.id, revised]]));
    expect(referencedFiles(mapped)).toEqual([revised, revised]);
    expect(referencedFiles(removeFraFile(mapped, revised)!)).toEqual([]);
    expect(() => validateDocument({ ...doc, fraCapture: mapped }, TEMPLATE)).toThrow();
    expect(() => validateEdit(draft(b), { revision: 1, capture: mapped, review: draft(b).review })).toThrow();
    expect(() => fraCaptureSchema.parse({ ...c, facts: { bogus: emptyFact() } })).toThrow();
  });
  it("does not accept altered source actions, stale writes or client-supplied approvals", () => {
    const b = fixture();
    b.audit.document.responses["15.02"].action = {
      text: "Fix the door",
      owner: "Manager",
      dueDate: "2027-01-07",
    };
    const d = draft(b),
      edit = { revision: d.revision, review: d.review, capture: d.capture };
    expect(validateEdit(d, edit)).toEqual(edit);
    expect(() => validateEdit(d, { ...edit, revision: 0 })).toThrow(/newer/);
    expect(() => validateEdit(d, { ...edit, review: { ...d.review, actions: [] } })).toThrow(/action/);
    expect(() => validateEdit(d, { ...edit, review: { ...d.review, signedOff: {} } })).toThrow();
    d.review.actions[0].include = false;
    expect(reviewIssues(d)).toContainEqual(expect.objectContaining({ id: "action-0" }));
  });
  it("prints the H&S question before its answer in the sections and in findings", () => {
    const b = fixture();
    b.audit.document.responses["15.01"] = { ...emptyResponse(), answer: "no", note: "Observed obstruction" };
    b.audit.document.responses["07.06"] = { ...emptyResponse(), answer: "yes" };
    const d = draft(b);
    const html = render(d);
    for (const [id, result] of [
      ["15.01", "No"],
      ["07.06", "Yes"],
    ]) {
      const title = d.source.rows.find((row) => row.id === id)!.title;
      const rows = html.split(`${id}</th><td><div>`).slice(1);
      expect(rows.length).toBeGreaterThanOrEqual(result === "No" ? 2 : 1);
      for (const block of rows) {
        const text = block
          .split("</td>")[0]
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&#x27;/g, "'");
        expect(text.startsWith(title + result)).toBe(true);
      }
    }
  });
  it("uses the existing cover, limitations, six travel tables, occupancy and both flow diagrams", () => {
    const b = fixture(),
      d = draft(b);
    const html = render(d);
    for (const key of [
      "fra-front-page",
      "Terms, Conditions and Limitations",
      "Enforcement and Insurers",
      "Specialist Advice",
      "Liability",
      "TABLE A",
      "TABLE B",
      "TABLE C",
      "TABLE D",
      "TABLE E",
      "TABLE F",
      "Standard (60 sq ft/person)",
      "Peak (30 sq ft/person)",
      "~100 people",
      "~200 people",
      "emergency-evacuation-flow.png",
      "fire-safety-responsibilities-flow.png",
    ])
      expect(html).toContain(key);
    expect(html).not.toMatch(
      /not issued|review copy|internal review|report template|template version|source revision|before issue/i,
    );
    expect(html).not.toContain(d.source.auditId);
    expect(html).not.toContain("permitted open and free access");
    expect(html).not.toContain("Regulatory Reform (Fire Safety) Order 2005");
    d.capture.facts.jurisdiction = { ...emptyFact(), value: "Wales" };
    expect(render(d)).toContain("Regulatory Reform (Fire Safety) Order 2005");
    d.capture.facts.sprinklers = { ...emptyFact(), state: "not-applicable", value: "No installation" };
    expect(render(d)).toContain('id="sprinklers"');
    d.capture.facts.smokeControl = { ...emptyFact(), state: "not-applicable", value: "No system" };
    expect(render(d)).not.toContain('id="sprinklers"');
    expect(render(d)).toContain("No installation");
  });
  it("respects explicit units and rejects ambiguous areas", () => {
    expect(visitOccupancy({ area: "600", areaUnit: "ft²" })).toContain("~10 people");
    expect(visitOccupancy({ area: "600", areaUnit: "m²" })).toContain("~108 people");
    for (const area of ["0", "unknown", "-50", "1,25", "1,2,3", ""])
      expect(visitOccupancy({ area, areaUnit: "m²" })).toBeNull();
  });
});
