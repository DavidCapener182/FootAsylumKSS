"use client";

import { ArrowRight, Loader2 } from "lucide-react";

export function NextStoreButton({
  name,
  online,
  busy,
  opening,
  onClick,
}: {
  name: string;
  online: boolean;
  busy: boolean;
  opening: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="studio-button studio-next-store"
      onClick={onClick}
      disabled={!online || busy || opening}
      aria-busy={opening}
    >
      <span>
        <small>{opening ? "Opening…" : online ? "Next store" : "Reconnect to open"}</small>
        {name}
      </span>
      {opening ? <Loader2 aria-hidden className="animate-spin" size={19} /> : <ArrowRight aria-hidden size={19} />}
    </button>
  );
}
