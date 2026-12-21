"use client";

import { useState } from "react";
import { History, Plus, X } from "lucide-react";
import { api } from "@/lib/audit-studio/client";
import type { AuditDocument, PreviousAction, PreviousActionReview } from "@/lib/audit-studio/types";
import { visitLabel } from "@/lib/audit-studio/workspace";
import { button, ConfirmAction, Field } from "./controls";

const actionType = (kind: PreviousAction["kind"]) =>
  kind === "FRA" ? "Fire risk assessment" : "Health and safety audit";

const outcomes = [
  ["improved", "Improved or still effective"],
  ["not-improved", "Not improved"],
  ["not-applicable", "Not applicable"],
] as const;

export function PreviousActions({
  auditId,
  document,
  disabled,
  onChange,
}: {
  auditId: string;
  document: AuditDocument;
  disabled: boolean;
  onChange: (reviews: PreviousActionReview[]) => void;
}) {
  const [available, setAvailable] = useState<PreviousAction[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remove, setRemove] = useState<PreviousActionReview>();
  const selected = document.previousActionReviews || [];
  const choices = available?.filter(a => !selected.some(s => s.id === a.id));
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      setAvailable(await api<PreviousAction[]>(`audits/${auditId}/previous-actions`));
    } catch (e) {
      setError(navigator.onLine && e instanceof Error ? e.message : "Reconnect to load previous actions.");
    } finally {
      setBusy(false);
    }
  };
  const change = (id: string, patch: Partial<PreviousActionReview>) =>
    onChange(selected.map(r => (r.id === id ? { ...r, ...patch } : r)));

  if (disabled && !selected.length) return null;
  return (
    <div className="studio-history studio-stack">
      <h4 className="flex items-center gap-2 font-semibold">
        <History size={18} /> Previous audit and fire safety actions
      </h4>
      {!disabled && (
        <>
          <p>Choose which actions to revisit. Check earlier reports for any actions missing here.</p>
          <button className={button} onClick={load} disabled={busy}>
            {busy ? "Loading…" : available ? "Refresh store actions" : "Load store actions"}
          </button>
          {error && (
            <p role="alert" className="studio-error">
              {error}
            </p>
          )}
          {choices &&
            (!choices.length ? (
              <p role="status">
                {available?.length
                  ? "All linked actions are selected."
                  : "No linked actions found. Check the previous reports before answering."}
              </p>
            ) : (
              <ul className="studio-history-choices">
                {choices.map(action => (
                  <li key={action.id}>
                    <button
                      disabled={selected.length >= 200}
                      onClick={() => onChange([...selected, { ...action, outcome: null, note: "" }])}
                    >
                      <span>
                        <small>
                          {actionType(action.kind)} · {visitLabel(action.date)} · {action.status}
                        </small>
                        {action.title}
                      </span>
                      <Plus size={18} aria-hidden />
                      <span className="sr-only">Add to this visit</span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </>
      )}
      {selected.map(action => (
        <fieldset key={action.id} className="studio-panel">
          <legend className="px-1 font-semibold">
            {actionType(action.kind)} · {visitLabel(action.date)}
          </legend>
          <p className="font-medium">{action.title}</p>
          {action.detail && action.detail !== action.title && (
            <p className="mt-2 whitespace-pre-line text-[var(--studio-text)]">{action.detail}</p>
          )}
          <div className="studio-options my-3" role="group" aria-label="Outcome at this visit">
            {outcomes.map(([value, label]) => (
              <button
                key={value}
                disabled={disabled}
                aria-pressed={action.outcome === value}
                data-result={value === "not-improved" ? "gap" : value}
                onClick={() => change(action.id, { outcome: value })}
              >
                {label}
              </button>
            ))}
          </div>
          <Field
            label="What did you check and find?"
            disabled={disabled}
            multiline
            value={action.note}
            onChange={note => change(action.id, { note })}
          />
          {!disabled && (
            <button
              className="mt-2 flex min-h-11 items-center gap-2 text-[var(--studio-red)]"
              onClick={() => setRemove(action)}
            >
              <X size={16} />
              Remove from this visit
            </button>
          )}
        </fieldset>
      ))}
      {remove && (
        <ConfirmAction
          title="Remove from this visit?"
          confirm="Remove"
          cancel="Keep"
          destructive
          onClose={() => setRemove(undefined)}
          onConfirm={() => {
            onChange(selected.filter(a => a.id !== remove.id));
            setRemove(undefined);
          }}
        >
          This removes your review of “{remove.title}” from this visit. The original action stays in the
          tracker.
        </ConfirmAction>
      )}
    </div>
  );
}
