import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openNextStore, previewNextStore } from "./server";

const from = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => ({ from }) }));

const user = { id: randomUUID(), name: "Test assessor" };
const audit = {
  id: randomUUID(),
  store_id: randomUUID(),
  document: { purpose: "store" },
  status: "completed",
  planned_manager_id: user.id,
};
const day = "2027-01-06";
const planned = {
  id: randomUUID(),
  store_name: "West Street",
  compliance_audit_2_assigned_manager_user_id: user.id,
  compliance_audit_2_planned_date: day,
};
const draftId = randomUUID();
const label = { id: planned.id, store_name: planned.store_name };

// A read-only fixture. Draft creation or a second write to the signed visit
// would fail because these queries deliberately have no mutation methods.
function query(data: unknown) {
  const result = Promise.resolve({ data, error: null });
  return Object.assign(result, {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    contains: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: () => result,
    maybeSingle: () => result,
  });
}

describe("Continuing a run from the FRA", () => {
  const drafts = query({ id: draftId });
  beforeEach(() => {
    vi.clearAllMocks();
    from.mockImplementation((table: string) => {
      if (table === "fa_audit_studio_audits") {
        const source = query(audit);
        source.select.mockImplementation(fields => fields === "*" ? source : drafts);
        return source;
      }
      if (table === "fa_audit_studio_publications") return query({ completed_planned_date: day });
      if (table === "fa_audit_studio_archive") return query(null);
      if (table === "fa_audit_studio_templates") return query({ definition: {} });
      if (table === "fa_stores") return query([planned]);
      return query([]);
    });
  });

  it("only previews the name and ID of the next stop on the signed-in auditor’s run", async () => {
    expect(await previewNextStore(audit.id, user.id)).toEqual(label);
    expect(await previewNextStore(audit.id, randomUUID())).toBeNull();
    expect(drafts.eq).not.toHaveBeenCalled();
  });

  it("returns the updated label without starting a different store when the plan changes", async () => {
    expect(await openNextStore(audit.id, { storeId: randomUUID(), linkOnly: true }, user))
      .toEqual({ auditId: null, next: label });
    expect(drafts.eq).not.toHaveBeenCalled();
  });

  it("opens the matching draft by ID without sending the full audit to the FRA page", async () => {
    expect(await openNextStore(audit.id, { storeId: planned.id, linkOnly: true }, user))
      .toEqual({ auditId: draftId });
    expect(drafts.eq).toHaveBeenCalledWith("planned_visit_date", day);
    expect(drafts.eq).toHaveBeenCalledWith("planned_manager_id", user.id);
    expect(drafts.eq).toHaveBeenCalledWith("store_id", planned.id);
    expect(drafts.is).toHaveBeenCalledWith("fa_audit_studio_archive", "null");
  });
});
