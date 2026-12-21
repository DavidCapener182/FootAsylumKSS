import { getDraft } from "./device-store";
import type { DeviceDraft } from "./types";

export type EditorLock = "checking" | "held" | "ready";

// Only one tab writes a draft. Other tabs follow committed device saves and
// pick up the latest copy before they can take over editing.
export function watchDraft(
  draft: DeviceDraft,
  lock: (state: EditorLock) => void,
  receive: (copy: DeviceDraft) => void,
  onError: (message: string) => void,
) {
  const name = `studio-edit:${draft.key}`;
  const controller = new AbortController();
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(name) : undefined;
  const { signal } = controller;
  let reading = false;
  let readNumber = 0;
  let release: (() => void) | undefined;

  const refresh = async () => {
    const request = ++readNumber;
    const saved = await getDraft(draft.userId, draft.bundle.audit.id);
    if (signal.aborted || request !== readNumber) return;
    if (!saved) throw new Error("No saved copy");
    receive(saved);
  };
  const follow = () => {
    if (reading)
      void refresh().catch(() => {
        if (!signal.aborted)
          onError("Couldn’t get the latest changes from the other tab. Reopen this audit.");
      });
  };
  if (channel) channel.onmessage = follow;
  window.addEventListener("focus", follow);
  const hold = async () => {
    const takingOver = reading;
    reading = false;
    if (takingOver) await refresh();
    if (signal.aborted) return;
    lock("ready");
    await new Promise<void>(resolve => {
      release = resolve;
    });
  };
  async function acquire() {
    const edit = await navigator.locks.request(name, { ifAvailable: true }, async acquired => {
      if (!acquired || signal.aborted) return false;
      await hold();
      return true;
    });
    if (edit || signal.aborted) return;
    reading = true;
    lock("held");
    follow();
    await navigator.locks.request(name, { signal }, hold);
  }
  void acquire().catch(() => {
    if (!signal.aborted) onError("Couldn’t start editing on this device. Reopen the audit to try again.");
  });
  return {
    notify: () => {
      if (!signal.aborted) channel?.postMessage("saved");
    },
    stop: () => {
      controller.abort();
      channel?.close();
      window.removeEventListener("focus", follow);
      release?.();
    },
  };
}
