import "fake-indexeddb/auto";
import { describe, it, expect, vi } from "vitest";
import {
  getDraft,
  getFiles,
  listDrafts,
  saveDraft,
  saveWithFiles,
  markFileSynced,
  draftKey,
  prepareOffline,
} from "./device-store";
import { TEMPLATE, emptyDocument } from "./template";
import type { DeviceDraft, LocalEvidence } from "./types";
function draft(userId: string): DeviceDraft {
  return {
    key: draftKey(userId, "audit"),
    userId,
    bundle: {
      audit: { id: "audit" } as DeviceDraft["bundle"]["audit"],
      template: TEMPLATE,
      evidence: [],
    },
    document: emptyDocument(),
    baseRevision: 0,
    generation: 1,
    syncedGeneration: 0,
    operationId: "stable-op",
    updatedAt: "2026-09-19",
  };
}
describe("Device evidence persistence", () => {
  it("returns control if the offline app never finishes installing", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { serviceWorker: { register: async () => ({}), ready: new Promise(() => {}) } });
    try {
      const failure = expect(prepareOffline()).rejects.toThrow(/could not be installed/);
      await vi.advanceTimersByTimeAsync(15000);
      await failure;
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
  it("retains actual attachment bytes with their question reference and stable operation", async () => {
    const d = draft("owner-A"),
      file: LocalEvidence = {
        id: "photo-A",
        auditId: "audit",
        userId: "owner-A",
        file: new Blob(["photo bytes"], { type: "image/jpeg" }),
        name: "evidence.jpg",
        type: "image/jpeg",
        synced: false,
      };
    d.document.evidence.push({
      id: file.id,
      questionId: "09.02",
      caption: "Stacking",
      location: "Stockroom",
    });
    await saveWithFiles(d, [file]);
    expect((await getDraft("owner-A", "audit"))?.operationId).toBe("stable-op");
    expect(await (await getFiles("owner-A", "audit"))[0].file.text()).toBe(
      "photo bytes",
    );
    await markFileSynced(file);
    expect((await getFiles("owner-A", "audit"))[0].synced).toBe(true);
    expect((await getFiles("owner-A", "audit"))[0].file.size).toBe(11);
  });
  it("never returns another user’s drafts or files", async () => {
    await saveDraft(draft("owner-B"));
    expect(await getFiles("owner-B", "audit")).toEqual([]);
    expect((await listDrafts("owner-B")).map((d) => d.userId)).toEqual([
      "owner-B",
    ]);
  });
  it("retains local changes until explicitly synced", async () => {
    const d = draft("owner-C");
    d.generation = 3;
    await saveDraft(d);
    const restored = await getDraft("owner-C", "audit");
    expect(restored?.generation).toBe(3);
    expect(restored?.syncedGeneration).toBe(0);
  });
});

import { removeDraft } from './device-store';
it('cancelling removes only the chosen account draft and its evidence', async () => {
  const a = draft('cancel-A'), b = draft('cancel-B');
  const file = (userId: string): LocalEvidence => ({id:'same-photo',auditId:'audit',userId,file:new Blob(['keep']),name:'photo',type:'image/jpeg',synced:false});
  await saveWithFiles(a,[file(a.userId)]);
  await saveWithFiles(b,[file(b.userId)]);
  await removeDraft(a.userId,'audit');
  expect(await getDraft(a.userId,'audit')).toBeUndefined();
  expect(await getFiles(a.userId,'audit')).toEqual([]);
  expect(await getDraft(b.userId,'audit')).toBeDefined();
  expect(await getFiles(b.userId,'audit')).toHaveLength(1);
});
it("reads only referenced attachments for this visit and account",async()=>{
  const d=draft("reference-user");
  const file = (id:string, auditId:string): LocalEvidence => ({
    id,auditId,userId:d.userId,file:new Blob([id]),name:id,type:"image/jpeg",synced:false,
  });
  await saveWithFiles(d,[file("photo-a","audit"),file("photo-b","audit"),file("photo-c","different-store")]);
  const refs=["photo-b","photo-c","missing"].map(id=>({id,caption:"",location:"",questionId:"04.01"}));
  expect((await getFiles(d.userId,"audit",refs)).map(f=>f.id)).toEqual(["photo-b"]);
  expect(await getFiles("other-user","audit",refs)).toEqual([]);
  expect(await getFiles(d.userId,"audit",[])).toEqual([]);
});
