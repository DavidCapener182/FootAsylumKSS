"use client";
import "./studio.css";
import "./checks.css";
import "./library.css";
import "./review.css";
import "./interviews.css";
import "./mobile-workspace.css";
import { AuditLibrary } from "./audit-library";
import type { NewAudit } from "./start-audit";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { api, ApiError, studioError } from "@/lib/audit-studio/client";
import { clientId } from "@/lib/audit-studio/client-id";
import { draftKey, getDraft, listDrafts, removeDraft, saveDraft } from "@/lib/audit-studio/device-store";
import type { AuditBundle, DeviceDraft, StudioBootstrap } from "@/lib/audit-studio/types";
import { AuditEditor } from "./audit-editor";
import { useVisitViewport } from "./use-visit-viewport";

type Props = { initial?: StudioBootstrap; offline?: boolean; openingVisit?: boolean };

function setAuditLocation(id?: string) {
  const url = new URL(window.location.href);
  if (url.pathname === "/offline") url.searchParams.set("studio", "1");
  if (id) url.searchParams.set("audit", id);
  else url.searchParams.delete("audit");
  window.history.replaceState(window.history.state, "", url);
}

async function loadVisit(userId: string, id: string, created?: AuditBundle): Promise<DeviceDraft> {
  const local = await getDraft(userId, id);
  if (local && (!navigator.onLine || local.generation !== local.syncedGeneration)) return local;
  let bundle: AuditBundle;
  try {
    bundle = created || (await api<AuditBundle>(`audits/${id}`));
  } catch (e) {
    if (local && !(e instanceof ApiError)) return local;
    throw e;
  }
  const draft: DeviceDraft = {
    key: draftKey(userId, id),
    userId,
    bundle,
    document: bundle.audit.document,
    baseRevision: bundle.audit.revision,
    generation: 0,
    syncedGeneration: 0,
    operationId: clientId(),
    updatedAt: bundle.audit.updated_at,
  };
  // A second tab may have made edits while the network request was running.
  const cache = async (write: boolean) => {
    const latest = await getDraft(userId, id);
    if (
      latest &&
      (!write || latest.generation !== latest.syncedGeneration || latest.baseRevision > draft.baseRevision)
    )
      return latest;
    if (write) await saveDraft(draft);
    return draft;
  };
  return navigator.locks
    ? navigator.locks.request(`studio-edit:${draft.key}`, { ifAvailable: true }, lock => cache(!!lock))
    : cache(true);
}

export function AuditStudioWorkspace({ initial, offline = false, openingVisit = false }: Props) {
  useVisitViewport();
  const [data, setData] = useState(initial),
    [loading, setLoading] = useState(!initial),
    [error, setError] = useState(""),
    [deviceDrafts, setDeviceDrafts] = useState<DeviceDraft[]>([]);
  const [active, setActive] = useState<DeviceDraft | null>(null),
    [online, setOnline] = useState(true),
    [search, setSearch] = useState(""),
    [runDate, setRunDate] = useState<string>(),
    [tab, setTab] = useState<"draft" | "completed">("draft"),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const connected = () => setOnline(navigator.onLine);
    connected();
    window.addEventListener("online", connected);
    window.addEventListener("offline", connected);
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", connected);
    };
  }, []);
  const userId = useRef(initial?.user.id || "");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let bootstrap = initial;
        if (!bootstrap) {
          try {
            bootstrap = await api<StudioBootstrap>("bootstrap");
          } catch (e) {
            if (e instanceof ApiError || (!offline && navigator.onLine)) throw e;
          }
        }
        if (!bootstrap) {
          const {
            data: { session },
          } = await createClient().auth.getSession();
          if (!session) throw new Error("Sign in online once before opening prepared audits on this device.");
          userId.current = session.user.id;
        } else userId.current = bootstrap.user.id;
        const drafts = await listDrafts(userId.current);
        if (!cancelled) {
          setData(bootstrap);
          setDeviceDrafts(drafts);
          const id = new URLSearchParams(window.location.search).get("audit");
          if (id && !bootstrap?.archivedAuditIds?.includes(id)) {
            const d = bootstrap
              ? await loadVisit(userId.current, id)
              : drafts.find(d => d.bundle.audit.id === id);
            if (d && !cancelled) setActive(d);
          }
          setLoading(false);
        }
      } catch (e) {
        if (!cancelled) {
          setError(studioError(e));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initial, offline]);
  useEffect(() => {
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (session && userId.current && session.user.id !== userId.current)) {
        userId.current = "";
        setActive(null);
        setDeviceDrafts([]);
        setData(undefined);
        setError("Sign in with the account that prepared this audit.");
      }
    });
    return () => subscription.unsubscribe();
  }, []);
  const refreshId = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++refreshId.current;
    const account = userId.current;
    if (!account) return;
    const local = await listDrafts(account);
    if (request !== refreshId.current || account !== userId.current) return;
    setDeviceDrafts(local);
    if (navigator.onLine) {
      const latest = await api<StudioBootstrap>("bootstrap");
      if (request === refreshId.current && account === userId.current && latest.user.id === account)
        setData(latest);
    }
  }, []);
  useEffect(() => {
    const reconnect = () => {
      if (!active || !data) void refresh().catch(e => setError(studioError(e)));
    };
    window.addEventListener("online", reconnect);
    const onReturn = () => {
      if (document.visibilityState === "visible" && navigator.onLine) reconnect();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [active, data, refresh]);
  const open = async (id: string, created?: AuditBundle) => {
    setBusy(true);
    setError("");
    const account = userId.current;
    try {
      const draft = await loadVisit(account, id, created);
      if (account !== userId.current) return;
      setActive(draft);
      setAuditLocation(id);
    } catch (e) {
      if (active) throw e;
      setError(studioError(e));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async (id: string, revision: number) => {
    setBusy(true);
    setError("");
    try {
      await api(`audits/${id}/cancel`, "POST", { revision });
      setData(current =>
        current ? { ...current, archivedAuditIds: [...(current.archivedAuditIds || []), id] } : current,
      );
      await removeDraft(userId.current, id);
      await refresh();
    } catch (e) {
      setError(studioError(e));
    } finally {
      setBusy(false);
    }
  };
  const openStoreVisit = async (visit: AuditBundle, stores?: StudioBootstrap["stores"]) => {
    setSearch("");
    setTab("draft");
    // Keep a newly opened stop findable if the phone loses signal before
    // the next library refresh.
    setData(current => current && {
      ...current,
      stores: stores ?? current.stores,
      audits: [visit.audit, ...current.audits.filter(a => a.id !== visit.audit.id)],
    });
    await open(visit.audit.id, visit);
  };
  const start = async (input: NewAudit) => {
    setBusy(true);
    setError("");
    try {
      await openStoreVisit(await api<AuditBundle>("audits", "POST", input));
    } catch (e) {
      setError(studioError(e));
    } finally {
      setBusy(false);
    }
  };
  if (loading && openingVisit)
    return (
      <div className="studio-surface audit-studio-editor">
        <p role="status" className="studio-file-status">
          <Loader2 size={24} className="motion-safe:animate-spin" aria-hidden />
          Opening visit…
        </p>
      </div>
    );
  if (active)
    return (
      <AuditEditor
        key={active.key}
        initial={active}
        fromOfflineShell={offline}
        stores={data?.stores ?? []}
        onNextStore={async storeId => {
          const { stores, visit } = await api<{ stores: StudioBootstrap["stores"]; visit: AuditBundle | null }>(
            `audits/${active.bundle.audit.id}/next-store`, "POST", { storeId },
          );
          if (active.userId !== userId.current) return;
          if (!visit) {
            setData(current => current && { ...current, stores });
            throw new Error("Your route has changed. Check the updated plan before continuing.");
          }
          setRunDate(visit.audit.planned_visit_date ?? undefined);
          await openStoreVisit(visit, stores);
        }}
        onBack={async last => {
          const { audit, publication } = last.bundle;
          const finished = !active.bundle.publication && publication?.completed_planned_date;
          if (finished) {
            setTab("draft");
            setSearch("");
            setRunDate(audit.planned_manager_id === userId.current ? finished : undefined);
            // Retire only the confirmed stop immediately, even if the refresh
            // is slow or the phone loses signal after publishing the report.
            setData(
              current =>
                current && {
                  ...current,
                  stores: current.stores.map(store =>
                    store.id === audit.store_id && store.plannedDate === finished
                      ? { ...store, plannedDate: null, assignedToYou: false, routeSequence: null }
                      : store,
                  ),
                },
            );
          } else {
            setTab(audit.status === "completed" ? "completed" : "draft");
          }
          setDeviceDrafts(previous => [last, ...previous.filter(d => d.key !== last.key)]);
          setActive(null);
          setAuditLocation();
          try {
            await refresh();
          } catch (e) {
            setError(studioError(e));
          }
        }}
        onRevision={async b => {
          setTab("draft");
          setSearch("");
          await open(b.audit.id, b);
        }}
      />
    );
  return (
    <AuditLibrary
      data={data}
      runDate={runDate}
      deviceDrafts={deviceDrafts}
      loading={loading}
      online={online}
      busy={busy}
      error={error}
      open={id => void open(id)}
      start={start}
      cancel={cancel}
      clearError={() => setError("")}
      tab={tab}
      setTab={setTab}
      search={search}
      setSearch={setSearch}
    />
  );
}
