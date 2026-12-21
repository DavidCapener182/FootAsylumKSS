import { z } from "zod";
import { fieldIds, factFields, evidenceRoles, type EvidenceRole } from "./fields";

const text = z.string().max(12000);
export const isDate = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const date = z.string().refine((v) => !v || isDate(v), "Enter a valid date.");
const dimension = z
  .string()
  .max(14)
  .regex(/^(?:\d+(?:\.\d{0,3})?)?$/);
const record = z
  .object({
    location: z.string().max(400),
    date,
    provider: z.string().max(400),
    detail: text,
    distance: dimension,
    width: dimension,
  })
  .strict();
export const emptyRecord = (): z.infer<typeof record> => ({
  location: "",
  date: "",
  provider: "",
  detail: "",
  distance: "",
  width: "",
});
const factSchema = z
  .object({
    state: z.enum(["recorded", "not-verified", "not-applicable"]),
    value: text,
    source: z.enum(["observation", "measurement", "document", "manager", "prior-assessment"]),
    reference: z.string().max(2000),
    evidenceIds: z.array(z.string().uuid()).max(300),
    records: z.array(record).max(50).optional(),
  })
  .strict();
export type FraFact = z.infer<typeof factSchema>;
export const emptyFact = (): FraFact => ({
  state: "recorded",
  value: "",
  source: "observation",
  reference: "",
  evidenceIds: [],
});
export const fraCaptureSchema = z
  .object({
    version: z.literal("fra-pilot-v1"),
    facts: z.record(factSchema).refine(
      (facts) =>
        Object.entries(facts).every(([id, f]) => {
          if (!fieldIds.has(id)) return false;
          const field = factFields.find((a) => a.id === id)!;
          return (
            (!field.options || !f.value || field.options.includes(f.value)) &&
            (!f.records?.length || !!field.repeat)
          );
        }),
      "Unknown fire assessment detail.",
    ),
    roles: z
      .record(
        z.string().uuid(),
        z.custom<EvidenceRole>((v) => typeof v === "string" && Object.hasOwn(evidenceRoles, v)),
      )
      .optional(),
  })
  .strict();
export type FraCapture = z.infer<typeof fraCaptureSchema>;
export const emptyCapture = (): FraCapture => ({ version: "fra-pilot-v1", facts: {} });
export function referencedFiles(c: FraCapture) {
  return [...Object.keys(c.roles || {}), ...Object.values(c.facts).flatMap((f) => f.evidenceIds)];
}
export function removeFraFile(c: FraCapture | undefined, id: string) {
  if (!c) return;
  const roles = { ...c.roles };
  delete roles[id];
  return {
    ...c,
    roles,
    facts: Object.fromEntries(
      Object.entries(c.facts).map(([k, f]) => [
        k,
        { ...f, evidenceIds: f.evidenceIds.filter((v) => v !== id) },
      ]),
    ),
  };
}
export const actionSchema = z
  .object({
    sourceQuestionId: z.string().max(80),
    text,
    owner: text,
    dueDate: date,
    priority: z.enum(["", "Low", "Medium", "High"]),
    include: z.boolean(),
    reason: z.string().max(2000).optional(),
  })
  .strict();
export const fraReviewSchema = z
  .object({
    assessor: text,
    assessmentDate: date,
    reviewDate: date,
    likelihood: z.enum(["", "Low", "Normal", "High"]),
    consequence: z.enum(["", "Slight Harm", "Moderate Harm", "Extreme Harm"]),
    rationale: text,
    reviewTriggers: text,
    limitations: text,
    limitationsAccepted: z.boolean(),
    actions: z.array(actionSchema).max(150),
  })
  .strict();
export type FraReview = z.infer<typeof fraReviewSchema>;
export const emptyReview = (): FraReview => ({
  assessor: "",
  assessmentDate: "",
  reviewDate: "",
  likelihood: "",
  consequence: "",
  rationale: "",
  reviewTriggers: "",
  limitations: "",
  limitationsAccepted: false,
  actions: [],
});
export type FraSignOff = {
  at: string;
  by: string;
  name: string;
  pdfRevision: number;
  sha256: string;
  signature: string;
  /** Absent on signed review-only copies created before store publication. */
  issued?: { storePath: string; sha256: string; rating: string };
};
export function factStatus(f?: FraFact) {
  if (!f) return "missing";
  if (f.state !== "recorded") return f.value.trim() || f.reference.trim() ? f.state : "missing";
  return f.value.trim() || f.records?.some((r) => r.detail.trim()) ? "recorded" : "missing";
}
export function captureIssues(c: FraCapture, r: FraReview) {
  const issues: Array<{ id: string; message: string }> = [];
  const add = (id: string, message: string) => issues.push({ id, message });
  for (const id of ["jurisdiction", "type"]) {
    if (factStatus(c.facts[id]) !== "recorded" || !c.facts[id].value.trim())
      add(id, id === "type" ? "Confirm the assessment type." : "Confirm the country.");
  }
  for (const field of factFields) {
    const f = c.facts[field.id];
    if (!f) continue;
    if (f.source === "prior-assessment" && f.state === "recorded" && !f.reference.trim())
      add(field.id, field.label + " — give the source and when you checked it.");
    if (f.state !== "recorded" && !f.reference.trim() && !f.value.trim())
      add(field.id, field.label + " — explain what you could not check or why it does not apply.");
    if (
      f.state === "recorded" &&
      f.records?.some(
        (rec) =>
          !rec.location.trim() ||
          !rec.detail.trim() ||
          [rec.distance, rec.width].some((n) => n && (!Number(n) || n.endsWith("."))),
      )
    )
      add(field.id, field.label + " — check the location, measurements and notes for each entry.");
  }
  if (!r.assessor.trim()) add("assessor", "Name the fire risk assessor.");
  if (!isDate(r.assessmentDate)) add("assessmentDate", "Enter the assessment date.");
  if (!isDate(r.reviewDate) || r.reviewDate < r.assessmentDate)
    add("reviewDate", "Set a review date on or after the assessment.");
  if (!r.likelihood) add("likelihood", "Choose the likelihood of fire.");
  if (!r.consequence) add("consequence", "Choose the potential consequences.");
  if (!r.rationale.trim()) add("rationale", "Explain the rating and any remaining concerns.");
  if (!r.reviewTriggers.trim()) add("reviewTriggers", "Record what would bring the review forward.");
  if (
    factFields.some(
      (f) => factStatus(c.facts[f.id]) === "missing" || c.facts[f.id]?.state === "not-verified",
    ) &&
    !r.limitations.trim()
  )
    add("reviewLimitations", "Explain how any gaps affect this assessment.");
  r.actions.forEach((a, i) => {
    if (a.include && (!a.text.trim() || !a.owner.trim() || !a.dueDate || !a.priority))
      add("action-" + i, "Finish action " + (i + 1) + " with its priority, owner and date.");
  });
  if (!r.limitationsAccepted)
    add("limitationsAccepted", "Confirm you have checked the evidence and limitations.");
  return issues;
}
// The audit revision transaction copies references in order, assigning a new
// ID to each attachment. Never attach a parent ID to a different check.
export function remapCapture(c: FraCapture, ids: ReadonlyMap<string, string>): FraCapture {
  const remap = (keys: string[]) => keys.flatMap((key) => ids.get(key) || []);
  return {
    ...c,
    roles: Object.fromEntries(
      Object.entries(c.roles || {}).flatMap(([key, role]) => {
        const next = ids.get(key);
        return next ? [[next, role]] : [];
      }),
    ),
    facts: Object.fromEntries(
      Object.entries(c.facts).map(([key, fact]) => [key, { ...fact, evidenceIds: remap(fact.evidenceIds) }]),
    ),
  };
}
