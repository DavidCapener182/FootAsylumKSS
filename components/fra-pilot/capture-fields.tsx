"use client";

import { visitFraEnabled } from "@/lib/audit-studio/config";
import { useState } from "react";
import { ChevronDown, Flame, Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/audit-studio/controls";
import {
  emptyCapture,
  emptyFact,
  emptyRecord,
  factStatus,
  type FraCapture,
  type FraFact,
} from "@/lib/fra-pilot/capture";
import { factFields, sources, states, type FraField } from "@/lib/fra-pilot/fields";
import type { AuditDocument, EvidenceReference } from "@/lib/audit-studio/types";
import "./fra.css";

type Props = {
  capture: FraCapture;
  onChange: (c: FraCapture) => void;
  disabled?: boolean;
  fields: readonly FraField[];
  evidence: readonly (EvidenceReference & { name?: string })[];
};
function RecordList({
  fact,
  field,
  patch,
}: {
  fact: FraFact;
  field: FraField;
  patch: (v: Partial<FraFact>) => void;
}) {
  const records = fact.records || [];
  if (!field.repeat) return null;
  return (
    <>
      {records.map((row, i) => {
        const update = (changes: Partial<typeof row>) =>
          patch({ records: records.map((r, j) => (i === j ? { ...r, ...changes } : r)) });
        return (
          <div key={i} className="fra-record">
            <strong>
              {field.repeat} {i + 1}
            </strong>
            <Field
              label={field.repeat === "Service" ? "Equipment or location" : "Reference and location"}
              value={row.location}
              onChange={(location) => update({ location })}
              maxLength={400}
            />
            {field.repeat === "Service" && (
              <Field
                label="Service provider"
                value={row.provider}
                maxLength={400}
                onChange={(provider) => update({ provider })}
              />
            )}
            <Field
              label={field.repeat === "Service" ? "Record date" : "Date checked"}
              value={row.date}
              type="date"
              onChange={(date) => update({ date })}
            />
            {field.repeat === "Route" && (
              <div className="fra-pair">
                {(["distance", "width"] as const).map((key) => (
                  <label key={key}>
                    {key === "distance" ? "Travel distance (m)" : "Clear width (mm)"}
                    <input
                      inputMode="decimal"
                      className="studio-input"
                      value={row[key]}
                      maxLength={14}
                      onChange={(e) => {
                        const n = e.target.value.replace(",", ".");
                        if (/^(?:\d+(?:\.\d{0,3})?)?$/.test(n)) update({ [key]: n });
                      }}
                    />
                  </label>
                ))}
              </div>
            )}
            <Field
              label="Findings and follow-up"
              multiline
              rows={2}
              value={row.detail}
              onChange={(detail) => update({ detail })}
            />
            <button
              type="button"
              className="fra-remove"
              onClick={() => patch({ records: records.filter((_, j) => i !== j) })}
            >
              <Trash2 size={16} /> Remove {field.repeat?.toLowerCase()} {i + 1}
            </button>
          </div>
        );
      })}
      {records.length < 50 && (
        <button
          type="button"
          className="studio-button"
          onClick={() => patch({ records: [...records, emptyRecord()] })}
        >
          <Plus size={16} />
          Add {field.repeat?.toLowerCase()} record
        </button>
      )}
    </>
  );
}

function ExtraField({
  field,
  capture,
  onChange,
  disabled,
  evidence,
}: { field: FraField } & Omit<Props, "fields">) {
  const [open, setOpen] = useState(false);
  const existing = capture.facts[field.id],
    fact = existing || emptyFact(),
    status = factStatus(existing);
  const patch = (change: Partial<FraFact>) =>
    onChange({ ...capture, facts: { ...capture.facts, [field.id]: { ...fact, ...change } } });
  const label = status === "missing" ? "Not recorded" : states[status];
  return (
    <details
      className="fra-fact"
      id={"fra-" + field.id}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span>{field.label}</span>
        <small data-ready={status === "recorded"}>{label}</small>
        <ChevronDown size={16} />
      </summary>
      {open && (
        <fieldset className="fra-fields" disabled={disabled}>
          <p>{field.hint}</p>
          {!field.options && (
            <label>
              Status
              <select
                aria-label={field.label + " status"}
                className="studio-input"
                value={fact.state}
                onChange={(e) => patch({ state: e.target.value as FraFact["state"] })}
              >
                {Object.entries(states).map(([key, title]) => (
                  <option key={key} value={key}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {field.options ? (
            <label>
              Choose an answer
              <select
                aria-label={field.label}
                className="studio-input"
                value={fact.value}
                onChange={(e) => patch({ state: "recorded", value: e.target.value })}
              >
                <option value="">Choose…</option>
                {field.options.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ) : (
            <Field
              label={fact.state === "recorded" ? field.label : "Reason or limitation"}
              multiline
              rows={2}
              value={fact.value}
              onChange={(value) => patch({ value })}
            />
          )}
          {fact.state === "recorded" && (
            <>
              <RecordList fact={fact} field={field} patch={patch} />
              <label>
                Source
                <select
                  className="studio-input"
                  value={fact.source}
                  onChange={(e) => patch({ source: e.target.value as FraFact["source"] })}
                >
                  {Object.entries(sources).map(([key, title]) => (
                    <option key={key} value={key}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <Field
            label="Document, date or person"
            maxLength={2000}
            value={fact.reference}
            onChange={(reference) => patch({ reference })}
          />
          {!!evidence.length && (
            <details className="fra-link-files">
              <summary>Link a visit photo or file ({fact.evidenceIds.length})</summary>
              {evidence.map((e, i) => (
                <label key={e.id} className="fra-checkbox">
                  <input
                    type="checkbox"
                    checked={fact.evidenceIds.includes(e.id)}
                    onChange={(event) =>
                      patch({
                        evidenceIds: event.target.checked
                          ? [...fact.evidenceIds, e.id]
                          : fact.evidenceIds.filter((x) => x !== e.id),
                      })
                    }
                  />
                  <span>
                    {[e.questionId, e.caption || e.name || "File " + (i + 1), e.location]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </label>
              ))}
            </details>
          )}
        </fieldset>
      )}
    </details>
  );
}
export function CaptureFields({ fields, ...props }: Props) {
  return (
    <div>
      {fields.map((field) => (
        <ExtraField key={field.id} {...props} field={field} />
      ))}
    </div>
  );
}
export function VisitFireDetails({
  page,
  doc,
  disabled,
  update,
}: {
  page: number;
  doc: AuditDocument;
  disabled: boolean;
  update: (change: (d: AuditDocument) => AuditDocument) => void;
}) {
  const fields = factFields.filter((f) => f.page === page);
  if (!visitFraEnabled() || doc.purpose !== "store" || !fields.length || (!doc.fraCapture && disabled))
    return null;
  const capture = doc.fraCapture || emptyCapture();
  const count = fields.filter((f) => factStatus(capture.facts[f.id]) !== "missing").length;
  return (
    <details className="studio-panel fra-extra">
      <summary>
        <Flame size={19} aria-hidden />
        <span>
          Fire assessment details{" "}
          <small>{count ? count + " of " + fields.length + " recorded" : "Optional"}</small>
        </span>
        <ChevronDown size={17} />
      </summary>
      <p>
        Your audit answers and photos go into the fire risk assessment automatically. Add extra details here
        or when you review the draft.
      </p>
      <CaptureFields
        fields={fields}
        capture={capture}
        onChange={(fraCapture) => update((d) => ({ ...d, fraCapture }))}
        disabled={disabled}
        evidence={doc.evidence}
      />
    </details>
  );
}
