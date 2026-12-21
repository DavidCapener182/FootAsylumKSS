"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Flame } from "lucide-react";
import { api, studioError } from "@/lib/audit-studio/client";
import type { AuditBundle } from "@/lib/audit-studio/types";

export function DraftLink({
  id,
  initial,
  online = true,
}: {
  id: string;
  initial?: AuditBundle["fraDraft"];
  online?: boolean;
}) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      const draft = await api<{ id: string; signed: boolean }>("audits/" + id + "/fra", "POST", {});
      setState(draft);
      window.location.assign("/audit-studio/fra-pilot/" + draft.id);
    } catch (e) {
      setState({ error: studioError(e) });
    } finally {
      setBusy(false);
    }
  };
  if (!online) return <p>Reconnect to review the fire assessment.</p>;
  if (state && "id" in state)
    return (
      <Link
        prefetch={false}
        className="studio-button studio-primary"
        href={"/audit-studio/fra-pilot/" + state.id}
      >
        <Flame size={17} />
        {state.signed ? "View signed FRA review" : "Review FRA draft"}
        <ArrowUpRight size={16} />
      </Link>
    );
  return (
    <div>
      {state && "error" in state && (
        <p role="alert" className="studio-notice">
          {state.error}
        </p>
      )}
      <button disabled={busy} type="button" className="studio-button studio-primary" onClick={open}>
        <Flame size={17} />
        {busy ? "Opening FRA…" : state ? "Retry FRA draft" : "Open fire assessment"}
        <ArrowUpRight size={16} />
      </button>
    </div>
  );
}
