import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
const state = vi.hoisted(() => ({
  user: null as null | { id: string; user_metadata?: Record<string, string> },
  profile: null as null | {
    role: string;
    account_status: string;
    full_name: string;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: state.profile }) }),
      }),
    }),
  }),
}));
import { requireStudioUser } from "./server";
import { requireFraReviewer } from "../fra-pilot/server";

afterEach(() => { vi.unstubAllEnvs(); });
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AUDIT_STUDIO_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_AUDIT_FRA_ENABLED", "true");
  state.user = { id: "test" };
  state.profile = { role: "admin", account_status: "active", full_name: "QA" };
});
describe("Audit Studio access", () => {
  it.each(["admin", "ops"])("allows an active %s account", async role => {
    state.profile!.role = role;
    expect(await requireStudioUser()).toEqual({ id: "test", name: "QA" });
    expect(await requireFraReviewer()).toEqual({ id: "test", name: "QA" });
  });
  it.each(["readonly", "client", "client_admin", "area_manager", "pending"])(
    "denies %s even with editable admin metadata",
    async (role) => {
      state.profile!.role = role;
      state.user!.user_metadata = { role: "admin" };
      await expect(requireStudioUser()).rejects.toMatchObject({ status: 403 });
      await expect(requireFraReviewer()).rejects.toMatchObject({ status: 403 });
    },
  );
  it.each(["disabled", "invited", "suspended", "pending"])(
    "denies auditors with %s status",
    async (status) => {
      state.profile!.account_status = status;
      for (const role of ["admin", "ops"]) {
        state.profile!.role = role;
        await expect(requireStudioUser()).rejects.toMatchObject({ status: 403 });
      }
    },
  );
  it("denies a signed-out request", async () => {
    state.user = null;
    await expect(requireStudioUser()).rejects.toMatchObject({ status: 401 });
  });
  it("honours the feature flag", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUDIT_STUDIO_ENABLED", "false");
    await expect(requireStudioUser()).rejects.toMatchObject({ status: 404 });
    await expect(requireFraReviewer()).rejects.toMatchObject({ status: 404 });
  });
  it("keeps the separate FRA switch for Operations", async () => {
    state.profile!.role = "ops";
    vi.stubEnv("NEXT_PUBLIC_AUDIT_FRA_ENABLED", "false");
    await expect(requireStudioUser()).resolves.toMatchObject({ id: "test" });
    await expect(requireFraReviewer()).rejects.toMatchObject({ status: 404 });
  });
});
