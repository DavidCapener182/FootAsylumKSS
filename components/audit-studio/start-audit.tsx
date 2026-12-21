"use client";

import { visitFraEnabled } from "@/lib/audit-studio/config";

import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  ClipboardCheck,
  FlaskConical,
  Loader2,
  MapPin,
  Search,
  Store,
  X,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { clientId } from "@/lib/audit-studio/client-id";
import type { AuditRecord, StoreOption, StudioBootstrap } from "@/lib/audit-studio/types";
import {
  localVisitDate,
  planLabel,
  searchStores,
  storesByArea,
  visitLabel,
  visitSteps,
  visitStoreGroups,
} from "@/lib/audit-studio/workspace";
import { button, Field, input, primary } from "./controls";

export type NewAudit = {
  id: string;
  storeId: string;
  auditor: string;
  purpose: "store" | "practice";
  plannedDate: string | null;
  visitDate: string;
  address: string;
};

export function StartAudit({
  data,
  runDate,
  initialStore,
  drafts,
  busy,
  online,
  error,
  close,
  start,
  resume,
}: {
  data: StudioBootstrap;
  runDate?: string;
  initialStore?: StoreOption;
  drafts: AuditRecord[];
  busy: boolean;
  online: boolean;
  error: string;
  close: () => void;
  start: (input: NewAudit) => void;
  resume: (id: string) => void;
}) {
  const [store, setStore] = useState<StoreOption | undefined>(initialStore);
  const [query, setQuery] = useState("");
  const [purpose, setPurpose] = useState<NewAudit["purpose"]>("store");
  const [auditor, setAuditor] = useState(data.user.name);
  const today = localVisitDate();
  // Keep the original booking visible, but don't backdate a new visit.
  const defaultDate = (s?: StoreOption) => (s?.plannedDate && s.plannedDate >= today ? s.plannedDate : today);
  const [visitDate, setVisitDate] = useState(() => defaultDate(initialStore));
  const [address, setAddress] = useState(initialStore?.address || "");
  const [id, setId] = useState(clientId);
  const searchRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState("all");
  const groups = useMemo(() => storesByArea(data.stores), [data.stores]);
  const filtered = visitStoreGroups(searchStores(groups, query, area), today, runDate);
  const stores = filtered.flatMap(group => group.stores);
  const findStores = (value: string, code = area) => {
    setQuery(value);
    setArea(code);
    if (results.current) results.current.scrollTop = 0;
  };
  const sameStore = drafts.filter(
    a => a.store_id === store?.id && a.status === "draft" && a.document.purpose === purpose,
  );
  const existing = sameStore.find(a => a.document.site.visitDate === visitDate) || sameStore[0];

  const choose = (next?: StoreOption) => {
    setStore(next);
    setVisitDate(defaultDate(next));
    setAddress(next?.address || "");
    setId(clientId());
    if (scroller.current) scroller.current.scrollTop = 0;
    if (!next) requestAnimationFrame(() => searchRef.current?.focus());
  };

  return (
    <Sheet
      open
      onOpenChange={open => {
        if (!open && !busy) close();
      }}
    >
      <SheetContent className="studio-surface studio-sheet sm:w-[510px]">
        <header className="studio-sheet-header">
          <SheetTitle>New audit</SheetTitle>
          <SheetDescription>
            {data.template.title} · {visitSteps(data.template).length} steps · up to{" "}
            {data.template.sections.reduce((n, s) => n + s.checks.length, 0)} checks
          </SheetDescription>
        </header>
        <div ref={scroller} className={`studio-sheet-body${store ? "" : " studio-store-picker"}`}>
          {!store ? (
            <>
              <div className="studio-store-filter">
                <label className="block font-semibold" htmlFor="studio-store-search">
                  Choose a store
                </label>
                {groups.length > 1 && (
                  <select
                    aria-label="Filter stores by area"
                    className={input}
                    value={area}
                    onChange={e => findStores(query, e.target.value)}
                  >
                    <option value="all">All areas</option>
                    {groups.map(group => (
                      <option key={group.code} value={group.code}>
                        {group.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="studio-search">
                <Search size={18} />
                <input
                  ref={searchRef}
                  id="studio-store-search"
                  type="text"
                  inputMode="search"
                  placeholder="Store, area, code or postcode"
                  autoComplete="off"
                  value={query}
                  onChange={e => findStores(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && stores.length === 1) choose(stores[0]);
                  }}
                  className={input}
                />
                {query && (
                  <button
                    aria-label="Clear store search"
                    onClick={() => {
                      findStores("");
                      searchRef.current?.focus();
                    }}
                  >
                    <X size={17} />
                  </button>
                )}
              </div>
              <p role="status" className="text-xs text-slate-600">
                {stores.length
                  ? `${stores.length} ${stores.length === 1 ? "store" : "stores"}`
                  : data.stores.length
                    ? area !== "all"
                      ? "No matches in this area. Try All areas."
                      : "No stores match. Try a different name, area, code or postcode."
                    : "There are no active stores available."}
              </p>
              <div className="studio-store-results" ref={results}>
                {filtered.map(group => (
                  <section key={group.code} aria-label={group.label}>
                    <h3>
                      <span>{group.label}</span>
                      <span>{group.stores.length}</span>
                    </h3>
                    <ul className="studio-store-list">
                      {group.stores.map(s => (
                        <li key={s.id}>
                          <button onClick={() => choose(s)}>
                            <MapPin size={18} />
                            <span className="min-w-0 flex-1">
                              <strong>{s.store_name}</strong>
                              {s.plannedDate && (
                                <small className="studio-plan-date">
                                  {planLabel(s.plannedDate, today)}
                                  {s.region && ` · ${s.region}`}
                                </small>
                              )}
                              <small>{[s.store_code, s.address].filter(Boolean).join(" · ")}</small>
                            </span>
                            <ChevronRight size={17} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </>
          ) : (
            <fieldset disabled={busy} className="min-w-0 space-y-5">
              <div className="studio-store-choice">
                <Store size={21} />
                <div className="min-w-0 flex-1">
                  <strong>{store.store_name}</strong>
                  {store.store_code && <small>{store.store_code}</small>}
                  {store.plannedDate && (
                    <small className="studio-plan-date">
                      {store.assignedToYou ? "Your visit" : "Team visit"} · {visitLabel(store.plannedDate)}
                    </small>
                  )}
                </div>
                <button className="min-h-11 text-sm font-semibold underline" onClick={() => choose()}>
                  Change
                </button>
              </div>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Audit type</legend>
                <div className="studio-options">
                  {(["store", "practice"] as const).map(value => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={purpose === value}
                      onClick={() => setPurpose(value)}
                    >
                      {value === "store" ? <ClipboardCheck size={17} /> : <FlaskConical size={17} />}
                      {value === "store" ? "Store audit" : "Practice"}
                      {purpose === value && <Check size={16} />}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[13px] leading-5 text-slate-600" aria-live="polite">
                  {purpose === "store"
                    ? "Completing this visit saves the score, actions and PDF to the store tracker." + (visitFraEnabled() ? " A fire risk assessment draft will be ready for review." : "")
                    : "Practice reports stay in Audit Studio and leave the store tracker unchanged."}
                </p>
              </fieldset>
              {existing && (
                <div className="studio-notice">
                  <p>There’s a draft for this store from {visitLabel(existing.document.site.visitDate)}.</p>
                  <button
                    className="inline-flex min-h-11 items-center gap-2 font-semibold underline"
                    onClick={() => resume(existing.id)}
                  >
                    Resume existing draft <ArrowRight size={16} />
                  </button>
                </div>
              )}
              <Field label="Auditor name" value={auditor} onChange={setAuditor} required maxLength={200} />
              <Field type="date" label="Visit date" value={visitDate} onChange={setVisitDate} required />
              <Field
                label="Store address"
                value={address}
                onChange={setAddress}
                required
                multiline
                maxLength={2000}
              />
            </fieldset>
          )}
        </div>
        <footer className="studio-sheet-footer">
          {error && (
            <p role="alert" className="mb-3 text-red-800">
              {error}
            </p>
          )}
          {!online && (
            <p role="status" className="mb-3 text-amber-800">
              Reconnect to start an audit.
            </p>
          )}
          <div className="flex gap-2">
            <button onClick={close} className={`${button} ${!store ? "w-full" : ""}`} disabled={busy}>
              Cancel
            </button>
            {store && (
              <button
                className={`${primary} flex-1`}
                disabled={busy || !online || !auditor.trim() || !visitDate || !address.trim()}
                onClick={() =>
                  start({
                    id,
                    storeId: store.id,
                    purpose,
                    plannedDate: purpose === "store" ? store.plannedDate ?? null : null,
                    visitDate,
                    auditor: auditor.trim(),
                    address: address.trim(),
                  })
                }
              >
                {busy ? <Loader2 className="animate-spin" size={16} /> : <ArrowRight size={17} />}
                {purpose === "store" ? "Start audit" : "Start practice"}
              </button>
            )}
          </div>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
