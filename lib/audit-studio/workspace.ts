import { getInternalAreaDisplayName, normalizeInternalAreaCode } from "@/lib/areas";
import { sectionTitle, STAFF_STEP, checkLabel, sectionSearch } from "./visit-guide";
export { sectionTitle, STAFF_STEP } from "./visit-guide";
import { MANAGER_QUESTIONS } from "./manager-questions";
import { scoreAudit, type ReviewDetail } from "./scoring";
import {
  effectiveResponse,
  interviewEntries,
  isInterviewDerived,
  staffDeduction,
  STAFF_UNDERSTANDING_IDS,
} from "./staff-interviews";
import { interviewAssessment } from "./interview-practical";
import type {
  AuditBundle,
  AuditDocument,
  AuditRecord,
  DeviceDraft,
  ScoreResult,
  StoreOption,
  StudioBootstrap,
  StudioQuestion,
  StudioSection,
  StudioTemplate,
} from "./types";

// Match the Stores directory. These are the regions used to arrange visits,
// separate from the reporting areas used for management reports.
const storeOrder = new Intl.Collator("en-GB", { numeric: true, sensitivity: "base" });
export function storesByArea(stores: StoreOption[]) {
  const groups = new Map<string, StoreOption[]>();
  for (const store of stores) {
    const code = normalizeInternalAreaCode(store.region) || "";
    const members = groups.get(code) ?? [];
    members.push(store);
    groups.set(code, members);
  }
  return [...groups]
    .sort(([a], [b]) => (a && b ? storeOrder.compare(a, b) : a ? -1 : b ? 1 : 0))
    .map(([code, members]) => ({
      code,
      label: getInternalAreaDisplayName(code),
      stores: members.sort(
        (a, b) =>
          storeOrder.compare(a.store_name, b.store_name) || storeOrder.compare(a.store_code, b.store_code),
      ),
    }));
}

export function searchStores(groups: ReturnType<typeof storesByArea>, query: string, area: string) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  return groups
    .filter(group => area === "all" || group.code === area)
    .map(group => {
      const name = group.label.toLowerCase();
      return {
        ...group,
        stores: group.stores.filter(s => {
          const value =
            `${name} ${group.code.replace(/^A(\d+)$/, "Area $1")} ${s.store_name} ${s.store_code} ${s.address || ""}`.toLowerCase();
          return terms.every(term => value.includes(term));
        }),
      };
    })
    .filter(group => group.stores.length);
}

const ukDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function visitLabel(date: string) {
  return date && Number.isFinite(Date.parse(date)) ? ukDate.format(new Date(date)) : "Date needed";
}

// Use the auditor's calendar day, including during British Summer Time.
export function localVisitDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function plannedVisits(stores: StoreOption[], today: string, runDate?: string) {
  return stores
    .filter((s): s is StoreOption & { plannedDate: string } => !!s.plannedDate)
    .sort((a, b) => {
      // Ownership takes priority even when a colleague's route starts sooner.
      if (!!a.assignedToYou !== !!b.assignedToYou) return a.assignedToYou ? -1 : 1;
      // Finish the run just started, including a route being worked a day late.
      if (a.assignedToYou && runDate && a.plannedDate !== b.plannedDate) {
        if (a.plannedDate === runDate) return -1;
        if (b.plannedDate === runDate) return 1;
      }
      const earlier = a.plannedDate < today;
      const otherEarlier = b.plannedDate < today;
      if (earlier !== otherEarlier) return earlier ? 1 : -1;
      // Today's route and future dates first, then any missed bookings (most recent first).
      return (
        (earlier ? b.plannedDate.localeCompare(a.plannedDate) : a.plannedDate.localeCompare(b.plannedDate)) ||
        (a.routeSequence ?? Number.MAX_SAFE_INTEGER) - (b.routeSequence ?? Number.MAX_SAFE_INTEGER) ||
        storeOrder.compare(a.store_name, b.store_name)
      );
    });
}

export function nextStoreOnRun(
  { audit, publication }: AuditBundle,
  stores: StoreOption[],
  userId: string,
) {
  // Only the publication receipt confirms a booked stop was closed. The
  // editable visit date may differ from the day the run was planned for.
  const day = publication?.completed_planned_date;
  if (
    !day || audit.status !== "completed" || audit.document.purpose !== "store" ||
    audit.parent_id || audit.planned_manager_id !== userId
  ) return;
  return plannedVisits(stores, day).find(
    s => s.assignedToYou && s.plannedDate === day && s.id !== audit.store_id,
  );
}

export function visitStoreGroups(groups: ReturnType<typeof storesByArea>, today: string, runDate?: string) {
  const planned = plannedVisits(
    groups.flatMap(group => group.stores),
    today,
    runDate,
  );
  if (!planned.length) return groups;
  return [
    { code: "mine", label: "Your planned visits", stores: planned.filter(s => s.assignedToYou) },
    { code: "planned", label: "Other planned visits", stores: planned.filter(s => !s.assignedToYou) },
    ...groups.map(group => ({ ...group, stores: group.stores.filter(s => !s.plannedDate) })),
  ].filter(group => group.stores.length);
}

export function planLabel(date: string, today: string) {
  return date === today
    ? `Today · ${visitLabel(date)}`
    : date < today
      ? `Planned for ${visitLabel(date)}`
      : visitLabel(date);
}

// Preserve the saved page IDs and report numbers when inserting interviews.
export function visitSteps(template: StudioTemplate): StudioSection[] {
  return template.sections.flatMap(section =>
    section.page === 3
      ? [
          section,
          {
            page: STAFF_STEP,
            title: "Staff interviews",
            total: 0,
            checks: [],
            evidence:
              "Ask staff independently. Compare their answers with the manager’s account and the store’s records.",
            practice: "Ask up to two colleagues. Only the topics you assess affect the score.",
          },
        ]
      : [section],
  );
}

export function visitStepNumber(page: number) {
  return page === STAFF_STEP ? 4 : page > 3 ? page + 1 : page;
}

export function interviewResult(entries: ReturnType<typeof interviewEntries>) {
  const marks = entries
    .filter(e => e.answer.askedThisVisit !== false)
    .map(e => interviewAssessment(e.answer, e.prompt.id));
  if (!marks.length) return "Not asked";
  if (marks.includes("gap")) return "No";
  if (marks.includes("understood")) return "Yes";
  return marks.every(mark => mark === "not-applicable") ? "N/A" : "In progress";
}

// A gap gives a No even when graded scoring awards partial points. Only
// display the points alongside the finding, never in place of the answer.
export function linkedAnswer(template: StudioTemplate, doc: AuditDocument, question: StudioQuestion) {
  const { id } = question;
  const response = effectiveResponse(doc, template, id);
  if (response.answer === "na")
    return isInterviewDerived(doc, id) && doc.optionalStaffSampling
      ? interviewResult(interviewEntries(doc, template, id))
      : "N/A";
  if (response.answer === "yes") return "Yes";
  if (response.answer === "no") return "No";
  return "Incomplete";
}

// Optional, unasked interview checks are automatically N/A. Don't credit them as
// work the auditor has done, or ask for them when looking for the next blank.
export function checkProgress(template: StudioTemplate, doc: AuditDocument, score: ScoreResult) {
  const skipped = STAFF_UNDERSTANDING_IDS.filter(
    id =>
      doc.optionalStaffSampling &&
      isInterviewDerived(doc, id) &&
      template.sections.some(s => s.checks.some(q => q.id === id)) &&
      effectiveResponse(doc, template, id).answer === "na",
  );
  const answered = Math.max(0, score.answered - skipped.length);
  const total = Math.max(answered, score.total - skipped.length);
  return { answered, total, skipped, percent: total ? Math.round((answered / total) * 100) : 0 };
}

export function auditList(data: StudioBootstrap | undefined, drafts: DeviceDraft[], deviceOnly = false) {
  const serverRows = new Map((data?.audits || []).map(a => [a.id, a]));
  const rows = deviceOnly ? new Map<string, AuditRecord>() : serverRows;
  const copies = new Map(drafts.map(d => [d.bundle.audit.id, d]));
  const archived = new Set(data?.archivedAuditIds);
  for (const d of drafts) {
    const { audit } = d.bundle;
    if (data && data.audits.length < 500 && !serverRows.has(audit.id)) continue;
    const unsynced = d.generation !== d.syncedGeneration;
    const server = rows.get(audit.id);
    // A cached, synced draft must never mask a later completion on another device.
    if (!server || unsynced || d.baseRevision > server.revision) {
      rows.set(audit.id, {
        ...audit,
        document: d.document,
        updated_at: unsynced ? d.updatedAt : audit.updated_at,
      });
    }
  }
  return [...rows.values()]
    .filter(a => !archived.has(a.id))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .map(audit => {
      const copy = copies.get(audit.id);
      const pending = !!copy && copy.generation !== copy.syncedGeneration;
      const template = (copy?.bundle.template || data?.template)!;
      const score = (audit.status === "completed" && audit.result) || scoreAudit(template, audit.document);
      return { audit, pending, score, progress: checkProgress(template, audit.document, score) };
    });
}

export function matchesAudit(audit: AuditRecord, search: string) {
  const { storeName, storeCode, visitDate, auditor, address } = audit.document.site;
  const date = visitDate.split("-").reverse().join("/");
  const terms = [storeName, storeCode, auditor, address, visitDate, date, visitLabel(visitDate)]
    .join(" ")
    .toLowerCase();
  return search
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every(term => terms.includes(term));
}

export function resumeSection(draft: DeviceDraft, savedPage?: number) {
  const { template } = draft.bundle;
  const doc = draft.document;
  if (savedPage && visitSteps(template).some(s => s.page === savedPage)) return savedPage;
  if (!Object.values(doc.responses).some(r => r.answer)) return 1;
  const next = template.sections.find(s =>
    s.checks.some(q => !effectiveResponse(doc, template, q.id).answer),
  );
  return next?.page ?? 17;
}

// Follow the same answer and staff-gap rules as the action list in the PDF.
export function visitFindings(template: StudioTemplate, doc: AuditDocument) {
  return template.sections.flatMap(section =>
    section.checks.flatMap(question => {
      const response = effectiveResponse(doc, template, question.id);
      if (response.answer !== "no" && !staffDeduction(doc, template, question.id, question.weight)) return [];
      return [{ question, response, page: section.page }];
    }),
  );
}

export function reviewPage(detail: ReviewDetail) {
  if (detail.questionId === "site") return detail.recommended ? 3 : 1;
  if (detail.questionId === "sign-off") return 17;
  if (detail.questionId === "staff-interviews") return STAFF_STEP;
  return Number(detail.questionId.split(".")[0]);
}

export function reviewGroups(template: StudioTemplate, details: ReviewDetail[]) {
  const groups = new Map<number, ReviewDetail[]>();
  for (const detail of details) {
    const page = reviewPage(detail);
    const rows = groups.get(page) || [];
    rows.push(detail);
    groups.set(page, rows);
  }
  return [...groups].map(([page, rows]) => {
    const section = template.sections.find(s => s.page === page);
    return { page, title: section ? sectionTitle(section) : "Staff interviews", rows };
  });
}
// Match the words an auditor might use as well as the original report wording.
const fieldLinks = [
  { page: 1, target: "site-visitDate", group: "Visit details", title: "Visit date", words: "date of visit" },
  { page: 1, target: "site-auditor", group: "Visit details", title: "Auditor", words: "auditor name" },
  {
    page: 1,
    target: "site-address",
    group: "Visit details",
    title: "Store address",
    words: "address postcode site",
  },
  {
    page: 2,
    target: "site-limitations",
    group: "Assessment terms",
    title: "What couldn’t you check?",
    words: "limitations missing documents",
  },
  ...MANAGER_QUESTIONS.map(q => ({
    page: 3,
    target: `site-${q.key}`,
    group: "Store manager Q&A",
    title: q.question,
    words:
      q.key === "assemblyPoint"
        ? "assembly point meeting place fire evacuation location"
        : q.key === "evacuationProcedure"
          ? "fire evacuation exit"
          : q.key === "deliveryControls" || q.key === "highStockControls"
            ? "local risks"
            : q.key === "contractorArrangements"
              ? "contractors visitors"
              : q.key.replace(/([A-Z])/g, " $1"),
  })),
  {
    page: 3,
    target: "site-exits",
    group: "Store manager Q&A",
    title: "Number of fire exits",
    words: "exit doors",
  },
  {
    page: 3,
    target: "site-floors",
    group: "Store manager Q&A",
    title: "Floors and building records",
    words: "premises systems landlord area enforcement",
  },
  {
    page: 17,
    target: "auditor-signature",
    group: "Actions and sign-off",
    title: "Auditor signature",
    words: "sign my name",
  },
  {
    page: 17,
    target: "store-signature",
    group: "Actions and sign-off",
    title: "Store signature",
    words: "representative manager sign",
  },
];

const checkAliases: Record<string, string> = {
  "05.02": "manager local risks deliveries high stock",
  "06.03": "fire meeting assembly point evacuation location",
  "07.01": "PAT plugs electrical",
  "07.02": "EICR electrics",
  "08.02": "signing book visitors",
  "10.01": "coshh cleaning products",
  "10.02": "coshh cleaning storage",
  "10.03": "coshh cleaning products instructions sheets",
  "11.03": "wet floor spills slips trips",
  "13.02": "first aider",
  "15.01": "fire exits blocked doors",
  "15.02": "fire door wedged propped",
  "15.04": "fra",
  "15.08": "fire drill",
  "16.03": "fra old actions",
};

function searchWords(text: string) {
  return text
    .toLowerCase()
    .replace(/[-’'&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function findInVisit(template: StudioTemplate, query: string) {
  const steps = visitSteps(template);
  const term = searchWords(query);
  if (!term) return { sections: steps, fields: [], matches: [] };
  const parts = term.split(" ");
  const match = (label: string) => {
    const text = searchWords(label);
    return parts.every(word => text.includes(word));
  };
  return {
    sections: steps.filter(s =>
      match(`${String(visitStepNumber(s.page)).padStart(2, "0")} ${sectionSearch(s)}`),
    ),
    fields: fieldLinks.filter(f => match(`${f.group} ${f.title} ${f.words}`)),
    matches: template.sections
      .flatMap(s => s.checks)
      .filter(q => match(`${q.id} ${q.question} ${checkLabel(q)} ${checkAliases[q.id] || ""}`)),
  };
}
