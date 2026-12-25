"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, List, Loader2, LockKeyhole } from "lucide-react";
import { Signature } from "@/components/audit-studio/signature";
import { useVisitViewport } from "@/components/audit-studio/use-visit-viewport";
import { EvidenceViewer } from "@/components/audit-studio/evidence-viewer";
import { NextStoreButton } from "@/components/audit-studio/next-store-button";
import { api } from "@/lib/audit-studio/requests";
import type { StoreOption } from "@/lib/audit-studio/types";
import { SignOffProgress } from "./sign-off-progress";
import { matchesIssuedResult, signOffStage, type PdfVersion } from "@/lib/fra-pilot/sign-off-progress";
import { reviewIssues, type FraDraft } from "@/lib/fra-pilot/model";
import type { FraCapture, FraReview, FraSignOff } from "@/lib/fra-pilot/capture";
import {
  Actions,
  ChecksBeforeSigning,
  Decision,
  Group,
  keys,
  Overview,
  Photos,
  steps,
  type Step,
} from "./review-sections";

type Preview = PdfVersion & { file: Blob };
type Stop = Pick<StoreOption, "id" | "store_name">;
type VisitLink = { auditId: string } | { auditId: null; next: Stop | null };
class OutdatedDraft extends Error {}
async function send<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  const response = await fetch(url, {
    method,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (response.status === 409)
    throw new OutdatedDraft(result?.error || "This assessment was updated elsewhere.");
  if (!response.ok || !result)
    throw new Error(result?.error || "The assessment service did not respond. Please try again.");
  return result;
}
async function loadPdf(url: string, revision: number): Promise<Preview> {
  const {
    url: link,
    hash,
    revision: pdfRevision,
  } = await send<{ url: string; hash: string; revision: number }>(url + "/pdf", { revision });
  const response = await fetch(link, { credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error("The PDF could not be downloaded. Try opening it again.");
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actual = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  if (hash !== actual) throw new Error("This copy could not be verified. Reopen the PDF to try again.");
  return { file: new Blob([bytes], { type: "application/pdf" }), hash, revision: pdfRevision };
}

export function FraEditor({ initial }: { initial: FraDraft }) {
  useVisitViewport();
  const [d, set] = useState(initial);
  const [step, select] = useState<Step>(initial.signedOff ? "approval" : "overview");
  const [problem, warn] = useState("");
  const [outdated, setOutdated] = useState(false);
  const [busy, lock] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, flag] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [viewer, view] = useState(false);
  const [seen, markSeen] = useState<PdfVersion>();
  const [signature, sign] = useState("");
  const [approved, confirm] = useState(false);
  const current = useRef(d);
  const pending = useRef<Promise<void>>();
  const edited = useRef(false);
  const scroll = useRef<HTMLDivElement>(null);
  const url = "/api/fra-pilot/" + d.id;
  const nextUrl = d.signedOff?.issued ? `audits/${d.source.auditId}/next-store` : null;
  const [next, setNext] = useState<Stop | null>(null);
  const [routeMessage, setRouteMessage] = useState("");
  const [routeVersion, refreshRoute] = useState(0);
  const [online, setOnline] = useState(true);
  // Looking up the run must never delay or invalidate a successful sign-off.
  // Opening a signed assessment or its PDF does not start another audit.
  useEffect(() => {
    if (!nextUrl) return;
    let request = 0;
    const checkRoute = () => {
      const id = ++request;
      setOnline(navigator.onLine);
      if (!navigator.onLine) return;
      api<Stop | null>(nextUrl)
        .then(stop => {
          if (id !== request) return;
          setNext(stop);
          setRouteMessage("");
        })
        .catch(() => {
          if (id !== request) return;
          setNext(null);
          setRouteMessage("Couldn’t check your next store.");
        });
    };
    checkRoute();
    window.addEventListener("offline", checkRoute);
    window.addEventListener("online", checkRoute);
    return () => {
      request++;
      window.removeEventListener("offline", checkRoute);
      window.removeEventListener("online", checkRoute);
    };
  }, [nextUrl, routeVersion]);
  const index = keys.indexOf(step);
  const stepName = (key: Step) => (key === "approval" && d.signedOff ? "Signed assessment" : steps[key]);
  function clearApproval() {
    markSeen(undefined);
    sign("");
    confirm(false);
  }
  function error(e: unknown) {
    if (e instanceof OutdatedDraft) {
      setOutdated(true);
      view(false);
      setPreview(undefined);
      clearApproval();
    }
    warn(
      e instanceof Error && !(e instanceof TypeError)
        ? e.message
        : "Check your connection and try again. Keep this page open.",
    );
  }
  function jump(to: Step, id?: string) {
    select(to);
    requestAnimationFrame(() => {
      const target = id ? document.getElementById("fra-" + id) : null;
      if (target instanceof HTMLDetailsElement) target.open = true;
      if (target) {
        target.scrollIntoView({ block: "start" });
        (target.matches("input,textarea,select")
          ? target
          : target.querySelector<HTMLElement>("summary,input,select,textarea")
        )?.focus({ preventScroll: true });
      } else {
        scroll.current?.scrollTo(0, 0);
        scroll.current?.focus({ preventScroll: true });
      }
    });
  }
  function edit(patch: Partial<FraReview>, capture?: FraCapture) {
    if (busy || outdated || current.current.signedOff) return;
    const previous = current.current;
    current.current = {
      ...previous,
      capture: capture || previous.capture,
      review: { ...previous.review, limitationsAccepted: false, ...patch },
    };
    set(current.current);
    edited.current = true;
    flag(true);
    setPreview(undefined);
    clearApproval();
  }
  async function persist() {
    if (pending.current) await pending.current;
    if (!edited.current || pending.current) return pending.current;
    const sent = current.current;
    setSaving(true);
    pending.current = send<{ revision: number }>(
      url,
      { revision: sent.revision, capture: sent.capture, review: sent.review },
      "PATCH",
    )
      .then(({ revision }) => {
        // Merge only the server revision. The assessor can keep typing during a save.
        edited.current = current.current !== sent;
        current.current = { ...current.current, revision };
        set(current.current);
        flag(edited.current);
        warn("");
      })
      .finally(() => {
        pending.current = undefined;
        setSaving(false);
      });
    return pending.current;
  }
  useEffect(() => {
    if (!dirty || busy || saving || problem || outdated) return;
    const timer = setTimeout(() => {
      void persist().catch(error);
    }, 1000);
    return () => clearTimeout(timer);
    // Persist reads the latest draft from the ref, including changes during the previous save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, dirty, busy, saving, problem, outdated]);
  useEffect(() => {
    if (!dirty) return;
    const caution = (e: BeforeUnloadEvent) => {
      if (!edited.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", caution);
    return () => window.removeEventListener("beforeunload", caution);
  }, [dirty]);
  async function run(label: string, task: (saved: FraDraft) => Promise<void>) {
    if (busy) return;
    lock(label);
    warn("");
    try {
      await persist();
      if (edited.current) throw new Error("Please save the draft before continuing.");
      await task(current.current);
    } catch (e) {
      error(e);
    } finally {
      lock("");
    }
  }
  function reloadLatest() {
    if (
      edited.current &&
      !window.confirm("Load the saved version? Your unsaved changes on this device will be lost.")
    )
      return;
    edited.current = false;
    window.location.reload();
  }
  const exit = () =>
    run("Saving", async () => {
      window.location.assign("/audit-studio/fra-pilot");
    });
  const openPdf = () =>
    run("Preparing PDF", async (saved) => {
      if (preview?.revision !== saved.revision) {
        const pdf = await loadPdf(url, saved.revision);
        if (pdf.revision !== saved.revision) {
          current.current = { ...saved, revision: pdf.revision };
          set(current.current);
        }
        clearApproval();
        setPreview(pdf);
      }
      view(true);
    });
  const stage = signOffStage({
    revision: d.revision,
    signedOff: d.signedOff,
    outdated, dirty, approved, signature, preview, seen,
    hasIssues: !d.signedOff && !!reviewIssues(d).length,
  });
  const canSign = stage === "confirm" || stage === "sign" || stage === "ready";
  const finish = () =>
    run("Signing", async (saved) => {
      if (stage !== "ready" || !preview || preview.revision !== saved.revision || saved.signedOff)
        throw new Error("Review the latest PDF and sign it.");
      const signed = await send<{ signedOff: FraSignOff; revision: number }>(url, {
        revision: saved.revision,
        hash: preview.hash,
        confirmed: approved,
        issue: true,
        signature,
      });
      if (!matchesIssuedResult(signed, preview))
        throw new OutdatedDraft("We couldn’t verify the signed result. Reload the latest assessment to check its status.");
      current.current = { ...saved, ...signed };
      set(current.current);
      setPreview(undefined);
      clearApproval();
      jump("approval");
    });
  const continueRun = () =>
    run("Opening next store", async () => {
      if (!nextUrl || !next || !navigator.onLine) return;
      setRouteMessage("");
      try {
        const link = await api<VisitLink>(nextUrl, "POST", { storeId: next.id, linkOnly: true });
        if (link.auditId === null) {
          setNext(link.next);
          setRouteMessage(link.next
            ? "Your route has changed. Check the new store below."
            : "There are no more stores on this run.");
          return;
        }
        window.location.assign("/audit-studio?audit=" + encodeURIComponent(link.auditId));
      } catch (e) {
        setRouteMessage(e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Couldn’t open the next store. Check your connection and try again.");
      }
    });
  const nextStore = nextUrl && (next || routeMessage) && (
    <div className="space-y-2">
      {routeMessage && <p role="status" className="text-sm">{routeMessage}</p>}
      {next ? (
        <NextStoreButton
          name={next.store_name}
          online={online}
          busy={!!busy}
          opening={busy === "Opening next store"}
          onClick={continueRun}
        />
      ) : (
        <button
          className="studio-button"
          disabled={!online || !!busy}
          onClick={() => { setRouteMessage(""); refreshRoute(v => v + 1); }}
        >
          {online ? "Check route again" : "Reconnect to check route"}
        </button>
      )}
    </div>
  );
  const update = (patch: Partial<FraReview>) => edit(patch);
  const setCapture = (c: FraCapture) => edit({}, c);
  return (
    <div className="studio-surface audit-studio-editor fra-review">
      <header className="studio-toolbar">
        <button
          className="studio-exit"
          onClick={exit}
          aria-label="Back to fire assessments"
          disabled={!!busy}
        >
          <ArrowLeft size={20} />
        </button>
        <div className="studio-identity">
          <h1>{d.source.site.storeName}</h1>
          <p>{d.signedOff?.issued ? "Signed FRA" : d.signedOff ? "Signed review" : "FRA draft"}</p>
        </div>
        {!d.signedOff && !outdated && (
          <button
            className="studio-save"
            data-warning={dirty}
            disabled={!dirty || saving || !!busy}
            onClick={() => void persist().catch(error)}
          >
            {saving ? "Saving…" : dirty ? "Save draft" : "Saved"}
          </button>
        )}
        <button className="studio-review-link" disabled={!!busy} onClick={() => jump("approval")}>
          {d.signedOff ? "PDF" : "Review"}
        </button>
        <div className="studio-progress" role="progressbar" aria-label="FRA section"
          aria-valuemin={1} aria-valuemax={keys.length} aria-valuenow={index + 1}>
          <span style={{ transform: `scaleX(${(index + 1) / keys.length})` }} />
        </div>
      </header>
      {problem && (
        <div className="fra-alert" role="alert">
          {problem}
          {outdated ? (
            <button onClick={reloadLatest}>Reload latest</button>
          ) : (
            <button onClick={() => (dirty ? void persist().catch(error) : warn(""))}>
              {dirty ? "Retry" : "Dismiss"}
            </button>
          )}
        </div>
      )}
      {busy && (
        <div className="fra-alert" role="status">
          <span>{busy}…</span>
          <Loader2 className="motion-safe:animate-spin" size={18} />
        </div>
      )}
      <div ref={scroll} className="studio-scroll" tabIndex={-1}>
        <div className="studio-content fra-stack" key={step}>
          <div className="studio-section-title">
            <div>
              <p className="studio-kicker">
                Fire risk assessment · {index + 1} of {keys.length}
              </p>
              <h2 className="studio-display">{stepName(step)}</h2>
            </div>
          </div>
          {step === "approval" && <SignOffProgress stage={stage} />}
          <fieldset
            className={step === "approval" && nextStore ? "fra-stack fra-run-actions" : "fra-stack"}
            disabled={!!busy || outdated}
          >
            {step === "overview" ? (
              <Overview d={d} jump={jump} />
            ) : step === "photos" ? (
              <Photos d={d} setCapture={setCapture} />
            ) : step === "actions" ? (
              <Actions d={d} update={update} jump={jump} />
            ) : step === "decision" ? (
              <Decision d={d} update={update} />
            ) : step === "approval" ? (
              <>
                {d.signedOff ? (
                  <section className="studio-panel fra-stack fra-approval">
                    <h3>
                      <LockKeyhole size={17} className="inline" />{" "}
                      {d.signedOff.issued ? "FRA signed and saved" : "Signed review"}
                    </h3>
                    <p>
                      {d.signedOff.name} ·{" "}
                      {new Date(d.signedOff.at).toLocaleString("en-GB", { timeZone: "Europe/London" })}
                    </p>
                    {d.signedOff.issued ? (
                      <>
                        <p>
                          Signed PDF saved to {d.source.site.storeName}. FRA tracker updated for{" "}
                          {new Date(d.review.assessmentDate).toLocaleDateString("en-GB", {
                            timeZone: "Europe/London",
                          })}
                          .
                        </p>
                        <a
                          className="studio-button"
                          href={`/fire-risk-assessment?store=${d.source.storeId}#fra-tracker`}
                        >
                          Open FRA tracker
                        </a>
                      </>
                    ) : (
                      <p>This earlier review was signed without updating the store’s FRA.</p>
                    )}
                  </section>
                ) : outdated ? (
                  <p className="studio-notice">Reload the latest assessment before previewing and signing again.</p>
                ) : !canSign ? (
                  <ChecksBeforeSigning d={d} jump={jump} />
                ) : null}
                {!viewer && nextStore}
                <button className="studio-button studio-primary" onClick={openPdf}>
                  <FileText size={18} />
                  {d.signedOff ? "Open signed PDF" : preview ? "View draft PDF again" : "Preview draft PDF"}
                </button>
                {canSign && (
                  <section className="studio-panel fra-stack">
                    <h3>Sign and update the FRA tracker</h3>
                    <p>
                      This locks the PDF for <strong>{d.source.site.storeName}</strong> and sets the
                      assessment date to{" "}
                      <strong>
                        {new Date(d.review.assessmentDate).toLocaleDateString("en-GB", {
                          timeZone: "Europe/London",
                        })}
                      </strong>
                      .
                    </p>
                    <label className="fra-checkbox">
                      <input type="checkbox" checked={approved} onChange={(e) => confirm(e.target.checked)} />
                      I am {d.review.assessor} and I’ve checked this PDF, including the photos and action
                      plan.
                    </label>
                    <Signature label="FRA assessor signature" value={signature} onChange={sign} />
                    <p role="status" className="fra-copy">
                      {busy === "Signing" ? "Waiting for the signed result…"
                        : stage === "confirm" ? "Confirm you’ve checked the PDF before signing."
                        : stage === "sign" ? "Add your assessor signature to continue."
                        : "Ready to sign and save to the store."}
                    </p>
                    <button
                      className="studio-button studio-primary"
                      disabled={stage !== "ready"}
                      onClick={finish}
                    >
                      <LockKeyhole size={17} />
                      Sign and save to store
                    </button>
                  </section>
                )}
              </>
            ) : (
              <Group group={step} d={d} setCapture={setCapture} />
            )}
          </fieldset>
        </div>
      </div>
      <footer className="studio-footer">
        <div>
          <button
            className="studio-button studio-previous"
            onClick={() => (index ? jump(keys[index - 1]) : exit())}
            disabled={!!busy}
          >
            <ChevronLeft size={17} />
            {index ? "Back" : "Exit"}
          </button>
          <label className="fra-folder">
            <List size={18} />
            Sections
            <select
              disabled={!!busy}
              aria-label="Go to section"
              value={step}
              onChange={(e) => jump(e.target.value as Step)}
            >
              {keys.map((k) => (
                <option key={k} value={k}>
                  {stepName(k)}
                </option>
              ))}
            </select>
          </label>
          <button
            className="studio-button studio-primary"
            disabled={!!busy || (outdated && step === "approval")}
            onClick={() => (step === "approval" ? openPdf() : jump(keys[index + 1]))}
          >
            {step === "approval" ? "PDF" : "Next"}
            <ChevronRight size={17} />
          </button>
        </div>
      </footer>
      {viewer && preview && (
        <EvidenceViewer
          open
          closeLabel="Back to FRA"
          onPdfReady={() => markSeen({ revision: preview.revision, hash: preview.hash })}
          onOpenChange={view}
          file={preview.file}
          url=""
          label={d.source.site.storeName}
          title={d.signedOff ? "Signed FRA" : "Draft FRA"}
          actions={nextStore}
          downloadName={
            "FRA-" +
            d.source.site.storeCode +
            (d.signedOff?.issued ? "-signed" : d.signedOff ? "-reviewed" : "-draft") +
            ".pdf"
          }
        />
      )}
    </div>
  );
}
