import { describe, expect, it } from "vitest";
import { changesBetween } from "./conflicts";
import { reviewDetails, scoreAudit } from "./scoring";
import { withCurrentInterviewScoring } from "./staff-interviews";
import { emptyDocument, emptyResponse, TEMPLATE } from "./template";
import type { AuditRecord, DeviceDraft, StudioBootstrap } from "./types";
import {
  storesByArea,
  searchStores,
  nextStoreOnRun,
  plannedVisits,
  visitStoreGroups,
  planLabel,
  visitStepNumber,
  visitSteps,
  findInVisit,
  sectionTitle,
  STAFF_STEP,
  auditList,
  checkProgress,
  matchesAudit,
  resumeSection,
  reviewGroups,
  visitFindings,
  visitLabel,
} from "./workspace";

function visit(): AuditRecord {
  const document = withCurrentInterviewScoring(
    emptyDocument({
      storeName: "City Centre",
      storeCode: "A11",
      visitDate: "2026-10-25",
      address: "1 Station Road",
      auditor: "Alex",
    }),
  );
  return {
    id: "audit",
    store_id: "store",
    created_by: "user",
    template_version: TEMPLATE.version,
    document,
    result: scoreAudit(TEMPLATE, document),
    status: "draft",
    revision: 1,
    updated_at: "2026-10-25T10:00:00Z",
    created_at: "2026-10-25T10:00:00Z",
    completed_at: null,
    parent_id: null,
    pdf_path: null,
    pdf_sha256: null,
    report_error: null,
  };
}
function copy(audit = visit()): DeviceDraft {
  return {
    key: "user:audit",
    userId: "user",
    bundle: { audit, template: TEMPLATE, evidence: [] },
    document: structuredClone(audit.document),
    baseRevision: audit.revision,
    generation: 0,
    syncedGeneration: 0,
    operationId: "op",
    updatedAt: audit.updated_at,
  };
}
const bootstrap = (audits: AuditRecord[]): StudioBootstrap => ({
  user: { id: "user", name: "Alex" },
  audits,
  stores: [],
  template: TEMPLATE,
});

describe("Audit Studio library", () => {
  it("searches mixed store, auditor and UK date terms without shifting the day", () => {
    const audit = visit();
    expect(visitLabel(audit.document.site.visitDate)).toBe("25 Oct 2026");
    expect(visitLabel("")).toBe("Date needed");
    for (const text of ["a11 alex", "CENTRE   25 Oct", "25/10/2026", "2026-10-25", "station road"])
      expect(matchesAudit(audit, text)).toBe(true);
    expect(matchesAudit(audit, "Manchester")).toBe(false);
  });
  it("keeps a later completion visible over a synced local draft", () => {
    const local = copy();
    const saved = visit();
    saved.status = "completed";
    saved.revision++;
    const rows = auditList(bootstrap([saved]), [local]);
    expect(rows).toHaveLength(1);
    expect(rows[0].audit.status).toBe("completed");
  });
  it("shows pending changes once and sorts by the latest edit", () => {
    const local = copy();
    const other = { ...visit(), id: "other", updated_at: "2026-10-26T11:00:00Z" };
    local.generation++;
    local.updatedAt = "2026-10-27T11:00:00Z";
    local.document.responses["04.01"] = { ...emptyResponse(), answer: "yes" };
    const data = bootstrap([other, visit()]);
    const rows = auditList(data, [local]);
    expect(rows.map(row => row.audit.id)).toEqual(["audit", "other"]);
    expect(rows[0]).toMatchObject({ pending: true, progress: { answered: 1, total: 55 } });
    expect(auditList({ ...data, archivedAuditIds: ["audit"] }, [local]).map(row => row.audit.id)).toEqual([
      "other",
    ]);
    expect(auditList(undefined, [local])[0].pending).toBe(true);
    expect(auditList(data, [local], true).map(row => row.audit.id)).toEqual(["audit"]);
    expect(auditList({ ...data, archivedAuditIds: ["audit"] }, [local], true)).toEqual([]);
    expect(auditList(bootstrap([other]), [local], true)).toEqual([]);
  });
});

describe("Audit Studio progress and review", () => {
  it("excludes unasked knowledge checks without changing the published score", () => {
    const doc = visit().document;
    const score = scoreAudit(TEMPLATE, doc);
    expect(score).toMatchObject({ total: 57, answered: 2 });
    expect(checkProgress(TEMPLATE, doc, score)).toEqual({
      total: 55,
      answered: 0,
      percent: 0,
      skipped: ["05.02", "06.03"],
    });
    doc.staffInterviews = [
      {
        id: "staff",
        colleague: "A",
        role: "Assistant",
        answers: {
          assembly: { asked: "Where?", reply: "By the gate", assessment: "understood", outcome: "" },
        },
      },
    ];
    expect(checkProgress(TEMPLATE, doc, scoreAudit(TEMPLATE, doc))).toMatchObject({
      total: 56,
      answered: 1,
      skipped: ["05.02"],
    });
  });
  it("uses a saved page or the first unanswered section and ends at sign-off", () => {
    const local = copy();
    expect(resumeSection(local, 300)).toBe(1);
    expect(resumeSection(local, 7)).toBe(7);
    for (const question of TEMPLATE.sections[3].checks)
      local.document.responses[question.id] = { ...emptyResponse(), answer: "yes" };
    expect(resumeSection(local)).toBe(5);
    for (const question of TEMPLATE.sections.flatMap(s => s.checks))
      local.document.responses[question.id] = { ...emptyResponse(), answer: "yes" };
    expect(resumeSection(local)).toBe(17);
  });
  it("links visit details to page one, recommendations to page three and signatures to page seventeen", () => {
    const doc = visit().document;
    doc.site.address = "";
    const groups = reviewGroups(TEMPLATE, reviewDetails(TEMPLATE, doc));
    expect(groups.find(g => g.page === 1)?.rows).toEqual([
      expect.objectContaining({ siteField: "address", recommended: false }),
    ]);
    expect(groups.find(g => g.page === 3)?.rows).toContainEqual(
      expect.objectContaining({ siteField: "exits", recommended: true }),
    );
    expect(groups.find(g => g.page === 17)?.rows.some(d => !d.recommended)).toBe(true);
  });
  it("includes both interview gaps and selected outstanding actions in the sign-off list", () => {
    const doc = visit().document;
    doc.staffInterviews = [
      {
        id: "staff",
        colleague: "Colleague A",
        role: "Assistant",
        answers: {
          assembly: {
            asked: "Where?",
            reply: "Unsure",
            assessment: "gap",
            gapSeverity: "minor",
            outcome: "Brief team",
          },
        },
      },
    ];
    doc.previousActionReviews = [
      {
        id: "item",
        kind: "FRA",
        title: "Sign",
        date: "2026-01-01",
        detail: "",
        status: "Open",
        outcome: "not-improved",
        note: "Sign missing",
      },
    ];
    expect(visitFindings(TEMPLATE, doc).map(f => f.question.id)).toEqual(["06.03", "16.03"]);
    const differences = changesBetween(doc, visit().document, TEMPLATE);
    expect(differences).toContainEqual(
      expect.objectContaining({ label: "Staff interviews", local: expect.stringContaining("Colleague A") }),
    );
    expect(differences).toContainEqual(
      expect.objectContaining({
        label: "Previous action · Sign",
        local: expect.stringContaining("Sign missing"),
      }),
    );
  });
});
describe("Finding things on a visit", () => {
  it("inserts the staff step without changing saved check numbers", () => {
    const steps = visitSteps(TEMPLATE);
    expect(steps.map(s => visitStepNumber(s.page))).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(steps.slice(0, 4).map(sectionTitle)).toEqual([
      "Visit details",
      "Assessment terms",
      "Store manager Q&A",
      "Staff interviews",
    ]);
    expect(resumeSection(copy(), STAFF_STEP)).toBe(STAFF_STEP);
    expect(steps.flatMap(s => s.checks)).toEqual(TEMPLATE.sections.flatMap(s => s.checks));
  });
  it("finds a manager answer and the related check in everyday words", () => {
    expect(findInVisit(TEMPLATE, "manager name").fields.some(f => f.target === "site-managerName")).toBe(
      true,
    );
    expect(findInVisit(TEMPLATE, "local risks").fields.some(f => f.target === "site-highStockControls")).toBe(
      true,
    );
    expect(findInVisit(TEMPLATE, "meeting place").fields.some(f => f.target === "site-assemblyPoint")).toBe(
      true,
    );
    expect(findInVisit(TEMPLATE, "06.03").matches.map(q => q.id)).toEqual(["06.03"]);
    expect(findInVisit(TEMPLATE, "first-aid").matches.some(q => q.id === "13.02")).toBe(true);
  });
});
describe("Choosing an audit store by area", () => {
  const stores = [
    { id: "a", store_name: "Another store", store_code: "S01" },
    { id: "b", store_name: "South", store_code: "S02", region: "A10" },
    { id: "c", store_name: "York", store_code: "S03", region: "A2" },
    { id: "d", store_name: "Glasgow", store_code: "S04", region: " A1 " },
    { id: "e", store_name: "Aberdeen", store_code: "S05", region: "a1", address: "AB11 5RG" },
  ];
  it("uses numeric area order, alphabetises stores, puts unassigned last and keeps the source intact", () => {
    const groups = storesByArea(stores);
    expect(groups.map(g => g.code)).toEqual(["A1", "A2", "A10", ""]);
    expect(groups[0].label).toContain("North & Scotland");
    expect(groups[0].stores.map(s => s.store_name)).toEqual(["Aberdeen", "Glasgow"]);
    expect(stores.map(s => s.id)).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("filters by area and searches within it by name, postcode, area or store code", () => {
    const groups = storesByArea(stores);
    for (const query of ["AB11 5rg", "S05", "Scotland S05", "Aberdeen", "A1 AB11"]) {
      expect(searchStores(groups, query, "A1").flatMap(g => g.stores.map(s => s.id))).toEqual(["e"]);
    }
    expect(searchStores(groups, "York", "A1")).toEqual([]);
    expect(searchStores(groups, "", "").map(g => g.label)).toEqual(["Unassigned"]);
    expect(searchStores(groups, "", "all").flatMap(g => g.stores)).toHaveLength(5);
  });
  it("puts the signed-in auditor's whole route ahead of earlier team bookings", () => {
    const today = "2027-01-05";
    const route = [
      { ...stores[0], plannedDate: today, routeSequence: 1, assignedToYou: false },
      { ...stores[1], plannedDate: "2027-02-02", routeSequence: 2, assignedToYou: true },
      { ...stores[2], plannedDate: "2027-02-02", routeSequence: 1, assignedToYou: true },
      { ...stores[3], plannedDate: "2027-01-06", routeSequence: 1, assignedToYou: false },
      { ...stores[4], assignedToYou: false },
    ];
    expect(plannedVisits(route, today).map(s => s.id)).toEqual(["c", "b", "a", "d"]);
    const groups = visitStoreGroups(storesByArea(route), today);
    expect(groups.slice(0, 2).map(g => g.label)).toEqual(["Your planned visits", "Other planned visits"]);
    expect(groups.map(g => g.stores.map(s => s.id))).toEqual([["c", "b"], ["a", "d"], ["e"]]);

    const others = route.map(s => ({ ...s, assignedToYou: !s.assignedToYou }));
    expect(plannedVisits(others, today).map(s => s.id)).toEqual(["a", "d", "c", "b"]);
    expect(visitStoreGroups(searchStores(storesByArea(route), "Glasgow", "all"), today).map(g => g.label))
      .toEqual(["Other planned visits"]);
  });
  it("offers the first remaining stop on the confirmed run, even if the visit date changed", () => {
    const day = "2027-01-06";
    const done = copy().bundle;
    done.audit.status = "completed";
    done.audit.document.purpose = "store";
    done.audit.document.site.visitDate = "2027-01-08";
    done.audit.planned_manager_id = "user";
    done.audit.store_id = stores[0].id;
    done.publication = {
      audit_year: 2027, audit_number: 1, pdf_path: "report.pdf",
      published_at: "2027-01-08T12:00:00Z", completed_planned_date: day,
    };
    const others = [
      { ...stores[0], plannedDate: day, routeSequence: 1, assignedToYou: true },
      { ...stores[1], plannedDate: day, routeSequence: 1, assignedToYou: false },
      { ...stores[2], plannedDate: "2027-01-08", routeSequence: 1, assignedToYou: true },
    ];
    const route = [
      ...others,
      { ...stores[4], plannedDate: day, routeSequence: 3, assignedToYou: true },
      { ...stores[3], plannedDate: day, routeSequence: 2, assignedToYou: true },
    ];
    expect(nextStoreOnRun(done, route, "user")?.id).toBe(stores[3].id);
    expect(nextStoreOnRun(done, others, "user")).toBeUndefined();
    expect(nextStoreOnRun(done, route, "colleague")).toBeUndefined();
    expect(nextStoreOnRun({ ...done, publication: null }, route, "user")).toBeUndefined();
    for (const audit of [
      { ...done.audit, status: "draft" as const },
      { ...done.audit, parent_id: "original" },
      { ...done.audit, document: { ...done.audit.document, purpose: "practice" as const } },
    ]) expect(nextStoreOnRun({ ...done, audit }, route, "user")).toBeUndefined();
    done.publication.completed_planned_date = null;
    expect(nextStoreOnRun(done, route, "user")).toBeUndefined();
  });
  it("finishes the active run even when overdue and goes back to normal order after its final stop", () => {
    const today = "2027-01-08", run = "2027-01-06";
    const route = [
      { ...stores[0], plannedDate: today, assignedToYou: true },
      { ...stores[1], plannedDate: run, routeSequence: 3, assignedToYou: true },
      { ...stores[2], plannedDate: run, routeSequence: 2, assignedToYou: true },
      { ...stores[3], plannedDate: run, routeSequence: 1, assignedToYou: false },
      { ...stores[4], plannedDate: null, assignedToYou: false },
    ];
    expect(plannedVisits(route, today, run).map(s => s.id)).toEqual(["c", "b", "a", "d"]);
    expect(visitStoreGroups(storesByArea(route), today, run)[0].stores.map(s => s.id)).toEqual(["c", "b", "a"]);
    const remaining = route.filter(s => !s.assignedToYou || s.plannedDate !== run);
    expect(plannedVisits(remaining, today, run).map(s => s.id)).toEqual(["a", "d"]);
  });
  it("keeps today's route, future dates and missed bookings in order for each auditor", () => {
    const today = "2026-12-31";
    const route = [
      { ...stores[0], plannedDate: "2026-12-30" },
      { ...stores[1], plannedDate: "2027-01-01" },
      { ...stores[2], plannedDate: today, routeSequence: 2, assignedToYou: true },
      { ...stores[3], plannedDate: today, routeSequence: 1, assignedToYou: true },
      { ...stores[4], plannedDate: today, routeSequence: 1 },
      { ...stores[4], id: "f", plannedDate: null },
    ];
    expect(plannedVisits(route, today).map(s => s.id)).toEqual(["d", "c", "e", "b", "a"]);
    expect(plannedVisits(route, "2027-01-01").map(s => s.id)).toEqual(["d", "c", "b", "e", "a"]);
    expect(planLabel(today, today)).toBe("Today · 31 Dec 2026");
    const groups = storesByArea(route);
    const sorted = visitStoreGroups(groups, today);
    expect(sorted.map(g => g.code)).toEqual(["mine", "planned", "A1"]);
    expect(sorted.flatMap(g => g.stores.map(s => s.id))).toEqual(["d", "c", "e", "b", "a", "f"]);
    expect(visitStoreGroups(searchStores(groups, "", "A2"), today).map(g => g.stores.map(s => s.id))).toEqual(
      [["c"]],
    );
  });
});
