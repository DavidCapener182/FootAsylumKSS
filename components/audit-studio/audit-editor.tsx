"use client";

import { visitFraEnabled } from "@/lib/audit-studio/config";
import { NextStoreButton } from "./next-store-button";

import { auditLabel } from "@/lib/audit/cycles";
import { clientId } from "@/lib/audit-studio/client-id";
import { Checks } from "./checks";
import { EvidenceControls } from "./evidence";
import { BuildingReport, CompletedViewer, ConflictNotice } from "./editor-notices";
import { VisitFireDetails } from "../fra-pilot/capture-fields";
import { removeFraFile } from "@/lib/fra-pilot/capture";
import { VisitSections } from "./visit-sections";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, studioError, syncDraft, cacheStoredEvidence } from "@/lib/audit-studio/client";
import { describeUpload, type FileUploadState, type UploadProgress } from "@/lib/audit-studio/upload-status";
import { getFiles, prepareOffline, saveDraft, saveWithFiles } from "@/lib/audit-studio/device-store";
import {
  emptyResponse,
  MAX_EVIDENCE,
  MAX_QUESTION_EVIDENCE,
  MAX_FILE_BYTES,
} from "@/lib/audit-studio/template";
import { reviewDetails, type ReviewDetail, formatScore, scoreAudit } from "@/lib/audit-studio/scoring";
import type {
  AuditBundle,
  AuditDocument,
  DeviceDraft,
  LocalEvidence,
  Response as AnswerResponse,
  SiteDetails,
  StaffInterviewTarget,
  StoreOption,
} from "@/lib/audit-studio/types";
import { makePreview } from "@/lib/audit-studio/preview";
import { StaffInterviews } from "./staff-interviews";
import { withCurrentInterviewScoring } from "@/lib/audit-studio/staff-interviews";
import { SignOffSection } from "./sign-off";
import { AuditReview } from "./audit-review";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { watchDraft, type EditorLock } from "@/lib/audit-studio/edit-lock";
import {
  AuditHeader,
  AuditNavigation,
  AuditTools,
  SectionHeading,
  SectionList,
  type Navigate,
} from "./audit-navigation";
import { button, primary, panel, ConfirmAction } from "./controls";
import {
  checkProgress,
  nextStoreOnRun,
  resumeSection,
  reviewPage,
  visitLabel,
  STAFF_STEP,
  visitSteps,
} from "@/lib/audit-studio/workspace";

export function AuditEditor({
  initial,
  fromOfflineShell = false,
  stores,
  onNextStore,
  onBack,
  onRevision,
}: {
  initial: DeviceDraft;
  fromOfflineShell?: boolean;
  stores: StoreOption[];
  onNextStore: (storeId: string) => Promise<void>;
  onBack: (draft: DeviceDraft) => void;
  onRevision: (bundle: AuditBundle) => Promise<void>;
}) {
  const [draft, setDraft] = useState(() =>
      initial.bundle.audit.status === "draft"
        ? { ...initial, document: withCurrentInterviewScoring(initial.document) }
        : initial,
    ),
    current = useRef(draft),
    queue = useRef(Promise.resolve()),
    syncing = useRef<Promise<void> | null>(null),
    editorMounted = useRef(true);
  const [section, setSection] = useState(() => {
      let saved: number | undefined;
      try {
        saved = Number(localStorage.getItem(`audit-page:${initial.key}`));
      } catch {}
      return initial.bundle.audit.status === "draft" ? resumeSection(initial, saved) : 1;
    }),
    [status, setStatus] = useState(
      initial.generation === initial.syncedGeneration ? "Saved online" : "Saved on this device",
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [openingStore, setOpeningStore] = useState(false),
    [online, setOnline] = useState(true),
    [conflict, setConflict] = useState<AuditBundle | null>(null),
    [files, setFiles] = useState<LocalEvidence[]>([]),
    [checkingFiles, setCheckingFiles] = useState(true),
    [uploadProgress, setUploadProgress] = useState<UploadProgress>(),
    [transfers, setTransfers] = useState<Record<string, FileUploadState>>({}),
    [attachment, setAttachment] = useState<{ question: string; error?: string }>(),
    [shellReady, setShellReady] = useState(fromOfflineShell && !navigator.onLine),
    [review, setReview] = useState(initial.bundle.audit.status === "completed"),
    [buildingReport, setBuildingReport] = useState(false),
    [reportOpen, setReportOpen] = useState(initial.bundle.audit.status === "completed" && navigator.onLine),
    [lock, setLock] = useState<EditorLock>(
      initial.bundle.audit.status === "draft" && navigator.locks ? "checking" : "ready",
    );
  const observer = useRef<ReturnType<typeof watchDraft>>();
  const otherTab = lock !== "ready";
  const prepared = shellReady && draft.document.evidence.every(ref => files.some(file => file.id === ref.id));
  // Offline downloads and an upload can finish after another photo was added.
  // Preserve newer files and the object URLs already in use by open previews.
  const mergeFiles = useCallback((incoming: LocalEvidence[]) => {
    const references = new Set(current.current.document.evidence.map(ref => ref.id));
    setFiles(existing => {
      const merged = new Map(existing.map(file => [file.id, file]));
      for (const file of incoming) {
        const previous = merged.get(file.id);
        if (!previous) merged.set(file.id, file);
        else if (file.synced && !previous.synced) merged.set(file.id, { ...previous, synced: true });
      }
      return [...merged.values()].filter(file => references.has(file.id));
    });
  }, []);
  const priorAuditStatus = useRef(draft.bundle.audit.status);
  useEffect(() => {
    if (priorAuditStatus.current !== "completed" && draft.bundle.audit.status === "completed") {
      setReview(true);
      setReportOpen(true);
    }
    priorAuditStatus.current = draft.bundle.audit.status;
  }, [draft.bundle.audit.status]);
  const [indexOpen, setIndexOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const [destination, setDestination] = useState<{ target?: string }>();
  useEffect(() => {
    if (initial.bundle.audit.status !== "draft" || otherTab) return;
    try {
      localStorage.setItem(`audit-page:${initial.key}`, String(section));
    } catch {}
  }, [initial.key, initial.bundle.audit.status, otherTab, section]);
  useEffect(() => {
    const region = scroll.current;
    if (!region || !destination) return;
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(destination.target || "studio-page-title");
      if (element) {
        for (let parent = element.parentElement; parent && parent !== region; parent = parent.parentElement)
          if (parent instanceof HTMLDetailsElement) parent.open = true;
        element.focus({ preventScroll: true });
      }
      if (destination.target && element) {
        region.scrollTop +=
          (element.closest(".studio-field") || element).getBoundingClientRect().top -
          region.getBoundingClientRect().top -
          20;
      } else region.scrollTop = 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [destination]);
  useEffect(() => {
    if (conflict && scroll.current) scroll.current.scrollTop = 0;
  }, [conflict]);
  const [returnInterview, setReturnInterview] = useState<StaffInterviewTarget>();
  const [resumeInterview, setResumeInterview] = useState<StaffInterviewTarget>();
  const navigate: Navigate = (page, target) => {
    setReturnInterview(undefined);
    setResumeInterview(undefined);
    setIndexOpen(false);
    setReview(page === 0);
    if (page) setSection(page);
    setDestination({ target });
  };
  const b = draft.bundle;
  const doc = draft.document;
  const template = b.template;
  const completed = b.audit.status === "completed";
  const readOnly = b.audit.status !== "draft" || otherTab || busy || !!conflict;
  const { score, issues, recommendations, progress } = useMemo(() => {
    const score = completed && b.audit.result ? b.audit.result : scoreAudit(template, doc);
    const details = completed ? [] : reviewDetails(template, doc);
    return {
      score,
      issues: details.filter(i => !i.recommended),
      recommendations: details.filter(i => i.recommended),
      progress: checkProgress(template, doc, score),
    };
  }, [b.audit.result, completed, template, doc]);
  const steps = useMemo(() => visitSteps(template), [template]);
  const position = steps.findIndex(s => s.page === section);
  const active = steps[position];
  const staffStep = !review && section === STAFF_STEP;
  const persist = useCallback((next: DeviceDraft) => {
    current.current = next;
    setDraft(next);
    setStatus("Saving on this device…");
    queue.current = queue.current
      .catch(() => {})
      .then(() => saveDraft(next))
      .then(() => {
        observer.current?.notify();
        if (current.current.generation === next.generation)
          setStatus(next.generation === next.syncedGeneration ? "Saved online" : "Saved on this device");
      })
      .catch(e => {
        setError(studioError(e));
        setStatus("Needs attention");
        throw e;
      });
    void queue.current.catch(() => {});
    return queue.current;
  }, []);
  useEffect(() => {
    if (b.audit.status !== "finalizing") return;
    const timer = setInterval(() => {
      void api<AuditBundle>(`audits/${b.audit.id}`)
        .then(result => {
          if (result.audit.status !== "finalizing")
            void persist({
              ...current.current,
              bundle: result,
              document: result.audit.document,
              baseRevision: result.audit.revision,
            });
        })
        .catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, [b.audit.id, b.audit.status, persist]);
  const update = (change: (d: AuditDocument) => AuditDocument) => {
    if (readOnly) return;
    const prev = current.current;
    void persist({
      ...prev,
      document: change(prev.document),
      generation: prev.generation + 1,
      operationId: clientId(),
      updatedAt: new Date().toISOString(),
    });
  };
  useEffect(() => {
    let mounted = true;
    editorMounted.current = true;
    getFiles(initial.userId, initial.bundle.audit.id, initial.document.evidence)
      .then(f => {
        if (mounted) mergeFiles(f);
      })
      .catch(e => {
        if (mounted) setError(studioError(e));
      })
      .finally(() => {
        if (mounted) setCheckingFiles(false);
      });
    const connectivity = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine && current.current.generation !== current.current.syncedGeneration)
        setStatus("Saved on this device");
    };
    connectivity();
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    // Only one editor on this device may write this draft at a time.
    let following = false;
    // Wait until React has finished mounting. In development React immediately
    // cleans up and re-runs effects, so an early lock request can block itself.
    queueMicrotask(() => {
      if (!mounted || initial.bundle.audit.status !== "draft") return;
      if (navigator.locks) {
        observer.current = watchDraft(
          initial,
          state => {
            following = state === "held";
            setLock(state);
          },
          saved => {
            const next =
              saved.bundle.audit.status === "draft"
                ? { ...saved, document: withCurrentInterviewScoring(saved.document) }
                : saved;
            const previous = current.current;
            current.current = next;
            setDraft(next);
            setStatus(next.generation === next.syncedGeneration ? "Saved online" : "Saved on this device");
            if (
              previous.document.evidence.map(e => e.id).join() !==
              next.document.evidence.map(e => e.id).join()
            ) {
              void getFiles(next.userId, next.bundle.audit.id, next.document.evidence)
                .then(items => {
                  if (mounted) mergeFiles(items);
                })
                .catch(e => {
                  if (mounted) setError(studioError(e));
                });
            }
          },
          setError,
        );
      }
      if (navigator.onLine)
        void prepareOffline()
          .then(() => cacheStoredEvidence(current.current))
          .then(cached => {
            if (mounted) {
              mergeFiles(cached);
              setShellReady(true);
            }
          })
          .catch(() => {
            if (mounted) setShellReady(false);
          });
    });
    const warn = (e: BeforeUnloadEvent) => {
      if (!following && current.current.generation !== current.current.syncedGeneration) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      mounted = false;
      editorMounted.current = false;
      observer.current?.stop();
      observer.current = undefined;
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
      window.removeEventListener("beforeunload", warn);
    };
  }, [initial, mergeFiles]);
  const saveOnline = useCallback(async () => {
    if (!navigator.onLine || current.current.bundle.audit.status !== "draft" || otherTab || conflict) return;
    setStatus("Syncing");
    setUploadProgress({ done: 0, total: 0 });
    setError("");
    try {
      // A failed IndexedDB transaction can be retried from Audit tools.
      await queue.current.catch(() => persist(current.current));
      const snapshot = current.current;
      const result = await syncDraft(
        snapshot,
        (done, total, transfer) => {
          if (!editorMounted.current) return;
          setUploadProgress({ done, total });
          if (transfer) {
            const { id, state } = transfer;
            setTransfers(previous => ({ ...previous, [id]: state }));
          }
        },
        () => editorMounted.current,
      );
      if (!editorMounted.current) return;
      const latest = current.current;
      const next = {
        ...latest,
        bundle: result,
        baseRevision: result.audit.revision,
        syncedGeneration: snapshot.generation,
      };
      await persist(next);
      mergeFiles(await getFiles(next.userId, next.bundle.audit.id, next.document.evidence));
      setTransfers({});
    } catch (e) {
      if (!editorMounted.current) return;
      setError(studioError(e));
      setStatus("Needs attention");
      if (e instanceof ApiError && e.status === 409) {
        try {
          setConflict(await api<AuditBundle>(`audits/${current.current.bundle.audit.id}`));
        } catch {}
      }
    } finally {
      if (editorMounted.current) setUploadProgress(undefined);
    }
  }, [otherTab, conflict, persist, mergeFiles]);
  const sync = useCallback(() => {
    if (!syncing.current) {
      syncing.current = saveOnline().finally(() => {
        syncing.current = null;
      });
    }
    return syncing.current;
  }, [saveOnline]);
  useEffect(() => {
    if (
      draft.generation === draft.syncedGeneration ||
      uploadProgress ||
      !online ||
      readOnly ||
      conflict ||
      status === "Needs attention"
    )
      return;
    const timer = setTimeout(() => {
      void sync();
    }, 1400);
    return () => clearTimeout(timer);
  }, [draft.generation, draft.syncedGeneration, online, readOnly, conflict, status, sync, uploadProgress]);
  const answer = (id: string, change: Partial<AnswerResponse>) =>
    update(d => ({
      ...d,
      responses: {
        ...d.responses,
        [id]: { ...emptyResponse(), ...d.responses[id], ...change },
      },
    }));
  const site = (field: keyof SiteDetails, value: string) =>
    update(d => ({ ...d, site: { ...d.site, [field]: value } }));
  const addFiles = async (questionId: string, selected: FileList | null) => {
    if (!selected?.length || readOnly) return;
    setBusy(true);
    setAttachment({ question: questionId });
    try {
      const incoming = [...selected];
      const questionCount = current.current.document.evidence.filter(e => e.questionId === questionId).length;
      if (questionCount + incoming.length > MAX_QUESTION_EVIDENCE)
        throw new Error(
          `Each question allows up to ${MAX_QUESTION_EVIDENCE} attachments. You can add ${Math.max(0, MAX_QUESTION_EVIDENCE - questionCount)} more.`,
        );
      if (current.current.document.evidence.length + incoming.length > MAX_EVIDENCE)
        throw new Error(`Up to ${MAX_EVIDENCE} attachments per audit.`);
      const saved: LocalEvidence[] = [];
      for (const file of incoming) {
        if (file.size > MAX_FILE_BYTES || file.size === 0)
          throw new Error("Each attachment must be between 1 byte and 25 MB.");
        const type =
          file.type ||
          (/\.heic$/i.test(file.name) ? "image/heic" : /\.heif$/i.test(file.name) ? "image/heif" : "");
        if (
          !["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"].includes(
            type,
          )
        )
          throw new Error("Attach a JPEG, PNG, WebP, HEIC photo or PDF.");
        saved.push({
          id: clientId(),
          auditId: b.audit.id,
          userId: draft.userId,
          file,
          preview: await makePreview(file),
          name: file.name,
          type,
          synced: false,
        });
      }
      await queue.current.catch(() => {});
      const prev = current.current,
        next = {
          ...prev,
          document: {
            ...prev.document,
            evidence: [
              ...prev.document.evidence,
              ...saved.map(f => ({
                id: f.id,
                questionId,
                caption: "",
                location: "",
              })),
            ],
          },
          generation: prev.generation + 1,
          operationId: clientId(),
          updatedAt: new Date().toISOString(),
        };
      // Serialise the atomic file transaction with any returning network
      // save, retaining the latest server revision if both finish together.
      const write = saveWithFiles(next, saved);
      queue.current = write.catch(() => {});
      await write;
      observer.current?.notify();
      if (current.current === prev) {
        current.current = next;
        setDraft(next);
        setStatus("Saved on this device");
      } else {
        await persist({
          ...current.current,
          document: next.document,
          generation: next.generation,
          operationId: next.operationId,
          updatedAt: next.updatedAt,
        });
      }
      mergeFiles(saved);
      setAttachment(undefined);
    } catch (e) {
      setAttachment({ question: questionId, error: studioError(e) });
    } finally {
      setBusy(false);
    }
  };
  const evidence = (id: string, controls?: ReactNode) => (
    <EvidenceControls
      key={id}
      questionId={id}
      feedback={attachment?.question === id ? attachment : undefined}
      stored={b.evidence}
      references={doc.evidence.filter(e => e.questionId === id)}
      files={files}
      checkingFiles={checkingFiles}
      transfers={transfers}
      retrySync={online && !readOnly && !uploadProgress ? sync : undefined}
      auditId={b.audit.id}
      readOnly={readOnly || busy}
      add={addFiles}
      update={(ref, change) =>
        update(d => ({
          ...d,
          evidence: d.evidence.map(e => (e.id === ref ? { ...e, ...change } : e)),
        }))
      }
      remove={id =>
        update(d => ({
          ...d,
          evidence: d.evidence.filter(e => e.id !== id),
          fraCapture: removeFraFile(d.fraCapture, id),
        }))
      }
    >
      {controls}
    </EvidenceControls>
  );
  const complete = async () => {
    if (busy || otherTab || conflict || !navigator.onLine) return;
    setBuildingReport(true);
    setBusy(true);
    setError("");
    try {
      await syncing.current;
      await queue.current;
      if (current.current.generation !== current.current.syncedGeneration || !navigator.onLine || conflict)
        throw new Error("Resolve saving and synchronisation before completing.");
      const result = await api<AuditBundle>(`audits/${b.audit.id}/complete`, "POST", {
        revision: current.current.baseRevision,
      });
      await persist({
        ...current.current,
        bundle: result,
        document: result.audit.document,
        baseRevision: result.audit.revision,
      });
      setReview(true);
      setReportOpen(true);
      setStatus(
        result.publication
          ? `Saved to store · ${auditLabel(result.publication.audit_year, result.publication.audit_number)}`
          : "Audit completed — PDF ready",
      );
      if (result.publicationError) setError(result.publicationError);
    } catch (e) {
      setError(studioError(e));
      setStatus("Needs attention");
    } finally {
      setBuildingReport(false);
      setBusy(false);
    }
  };
  const next = nextStoreOnRun(b, stores, initial.userId);
  const continueRun = async () => {
    if (!next || busy || !navigator.onLine) return;
    setBusy(true);
    setOpeningStore(true);
    setError("");
    try {
      await onNextStore(next.id);
    } catch (e) {
      setError(studioError(e));
    } finally {
      setOpeningStore(false);
      setBusy(false);
    }
  };
  const nextStoreButton = next && (
    <NextStoreButton
      name={next.store_name}
      online={online}
      busy={busy}
      opening={openingStore}
      onClick={continueRun}
    />
  );
  const revise = async () => {
    setBusy(true);
    setError("");
    try {
      const revised = await api<AuditBundle>(`audits/${b.audit.id}/revise`, "POST", { id: clientId() });
      await onRevision(revised);
    } catch (e) {
      setError(studioError(e));
    } finally {
      setBusy(false);
    }
  };
  const publishToStore = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api<AuditBundle>(`audits/${b.audit.id}/publish`, "POST", {
        storeId: b.audit.store_id,
      });
      await persist({
        ...current.current,
        bundle: result,
        document: result.audit.document,
        baseRevision: result.audit.revision,
      });
      setStatus("Saved to store");
    } catch (e) {
      setError(studioError(e));
    } finally {
      setBusy(false);
    }
  };
  const prepare = async () => {
    setBusy(true);
    setError("");
    try {
      await queue.current;
      await prepareOffline();
      mergeFiles(await cacheStoredEvidence(current.current));
      setShellReady(true);
    } catch (e) {
      setError(studioError(e));
    } finally {
      setBusy(false);
    }
  };
  const reconcile = async (keepLocal: boolean) => {
    if (!conflict || busy || (keepLocal && conflict.audit.status !== "draft")) return;
    setBusy(true);
    const previous = current.current;
    const next = {
      ...previous,
      bundle: conflict,
      document: keepLocal ? previous.document : conflict.audit.document,
      baseRevision: conflict.audit.revision,
      generation: previous.generation + 1,
      syncedGeneration: keepLocal ? previous.syncedGeneration : previous.generation + 1,
      operationId: clientId(),
    };
    try {
      await persist(next);
      setConflict(null);
      setError("");
      if (!keepLocal) {
        setTransfers({});
        setFiles(await getFiles(next.userId, next.bundle.audit.id, next.document.evidence));
        setShellReady(false);
      }
    } catch (e) {
      setError(studioError(e));
    } finally {
      setBusy(false);
    }
  };
  const [interviewsOpen, setInterviewsOpen] = useState(false);
  const [interviewTarget, setInterviewTarget] = useState<StaffInterviewTarget>();
  const [interviewCheck, setInterviewCheck] = useState<string>();
  const openInterviews = (target?: StaffInterviewTarget, check?: string) => {
    setInterviewCheck(check);
    setIndexOpen(false);
    setInterviewTarget(target);
    setInterviewsOpen(true);
  };
  const goToDetail = (issue: ReviewDetail) => {
    if (issue.questionId === "staff-interviews") return openInterviews(issue.interviewTarget);
    if (issue.questionId === "site") return navigate(reviewPage(issue), `site-${issue.siteField}`);
    if (issue.questionId === "sign-off")
      return navigate(17, issue.recommended ? "store-signature" : "auditor-signature");
    const check = `audit-question-${issue.questionId}`;
    navigate(reviewPage(issue), issue.checkField ? `${check}-${issue.checkField}` : check);
  };
  const leave = async () => {
    if (busy) return;
    setBusy(true);
    let timeout: number | undefined;
    try {
      await queue.current;
      if (navigator.onLine && !readOnly && current.current.generation !== current.current.syncedGeneration) {
        // Exit is safe once the local write commits. Give the last edit a
        // chance to sync immediately, without trapping a phone on a slow link.
        await Promise.race([
          sync(),
          new Promise<void>(resolve => {
            timeout = window.setTimeout(resolve, 2000);
          }),
        ]);
        await queue.current;
      }
      onBack(current.current);
    } catch (e) {
      setError(studioError(e));
      setBusy(false);
    } finally {
      window.clearTimeout(timeout);
    }
  };
  const canFinish =
    online &&
    !readOnly &&
    !issues.length &&
    draft.generation === draft.syncedGeneration &&
    status === "Saved online";
  const index = (
    <SectionList
      page={review ? 0 : section}
      template={template}
      progress={progress}
      score={score}
      navigate={navigate}
      issues={issues}
      staffCount={doc.staffInterviews?.length || 0}
      review={() => navigate(0)}
    />
  );
  const last = steps.length;
  const staffPanel = (
    <StaffInterviews
      inline={staffStep}
      frozen={completed}
      doc={doc}
      template={template}
      readOnly={readOnly}
      questionId={staffStep ? undefined : interviewCheck}
      readOnlyReason={
        conflict
          ? "The online copy changed. Compare both versions to continue editing."
          : completed
            ? "This completed audit is read-only."
            : otherTab
              ? "You can see changes here. Close the other tab to edit this audit."
              : b.audit.status === "finalizing"
                ? "The report is being prepared."
                : "Finishing the last change…"
      }
      compare={
        conflict
          ? () => {
              setInterviewsOpen(false);
              if (scroll.current) scroll.current.scrollTop = 0;
            }
          : undefined
      }
      target={staffStep ? resumeInterview : interviewTarget}
      update={update}
      status={status}
      close={() => setInterviewsOpen(false)}
      onManager={(key, person) => {
        setInterviewsOpen(false);
        navigate(3, `site-${key}`);
        setReturnInterview(person);
      }}
      onQuestion={(id, person) => {
        navigate(Number(id.split(".")[0]), `audit-question-${id}`);
        if (staffStep) setReturnInterview(person);
      }}
    />
  );
  return (
    <div className="studio-surface audit-studio-editor">
      {buildingReport && <BuildingReport />}
      {completed && reportOpen && (
        <CompletedViewer bundle={b} close={() => setReportOpen(false)} error={error} nextStore={nextStoreButton} />
      )}
      {confirmFinish && (
        <ConfirmAction
          title={
            doc.purpose === "store"
              ? `Complete the audit for ${doc.site.storeName}?`
              : "Complete this practice audit?"
          }
          confirm={doc.purpose === "store" ? "Complete and publish" : "Complete practice"}
          cancel="Keep editing"
          onClose={() => setConfirmFinish(false)}
          onConfirm={() => {
            setConfirmFinish(false);
            if (canFinish) void complete();
          }}
        >
          <p className="mb-2 font-semibold">
            {formatScore(score.percentage)} · {score.outcome}
          </p>
          <p>
            This locks the answers, signatures and evidence into a read-only PDF.
            {doc.purpose === "store"
              ? " The store tracker will receive the score, report and actions." + (visitFraEnabled() ? " A separate fire risk assessment (FRA) draft will be ready for you to review and sign." : "")
              : " Practice audits stay outside the store tracker."}
          </p>
          {b.audit.planned_visit_date && doc.purpose === "store" && (
            <p className="mt-2">
              {doc.site.visitDate < b.audit.planned_visit_date
                ? `The later booking for ${visitLabel(b.audit.planned_visit_date)} will stay on the plan.`
                : `Saving to the store marks the visit planned for ${visitLabel(b.audit.planned_visit_date)} complete.`}
            </p>
          )}
        </ConfirmAction>
      )}
      <AuditHeader
        doc={doc}
        progress={progress}
        online={online}
        status={status}
        upload={uploadProgress}
        busy={busy}
        readOnly={completed}
        onBack={leave}
        showTools={() => setToolsOpen(true)}
        review={review}
        onReview={() => navigate(0)}
      />
      {toolsOpen && (
        <AuditTools
          bundle={b}
          doc={doc}
          status={status}
          upload={uploadProgress}
          online={online}
          readOnly={readOnly}
          prepared={prepared}
          busy={busy}
          error={error}
          sync={sync}
          prepare={prepare}
          close={() => setToolsOpen(false)}
        />
      )}
      <Sheet open={indexOpen} onOpenChange={setIndexOpen}>
        <SheetContent
          className="studio-surface studio-sheet studio-section-sheet"
          onOpenAutoFocus={event => {
            event.preventDefault();
            const sheet = event.currentTarget as HTMLElement;
            (sheet.querySelector<HTMLElement>('[aria-current="step"]') ?? sheet).focus({ preventScroll: true });
          }}
        >
          <header className="studio-sheet-header">
            <SheetTitle>Sections</SheetTitle>
            <SheetDescription>
              {doc.site.storeName} · {steps.length} steps
            </SheetDescription>
          </header>
          {index}
        </SheetContent>
      </Sheet>
      {interviewsOpen && !staffStep && staffPanel}
      <div className="studio-body">
        <aside className="studio-sidebar">{index}</aside>
        <div className="studio-main">
          <div
            className="studio-scroll"
            id="audit-section-content"
            role="region"
            aria-label="Audit questions"
            tabIndex={-1}
            ref={scroll}
          >
            <div className="studio-content">
              {error && !conflict && (
                <div
                  role="alert"
                  className="mb-4 whitespace-pre-line rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
                >
                  {error}
                  {status === "Needs attention" && draft.generation !== draft.syncedGeneration && !readOnly && (
                    <button className={`${button} mt-3 block`} disabled={!online || !!uploadProgress} onClick={sync}>
                      {online ? "Retry sync" : "Reconnect to retry"}
                    </button>
                  )}
                </div>
              )}
              {lock === "held" && !completed && (
                <p className="mb-4 rounded-lg bg-amber-100 p-4 text-sm">
                  This audit is open in another tab. You can see saved changes here. Close the other tab to
                  edit here.
                </p>
              )}
              {conflict && <ConflictNotice doc={doc} conflict={conflict} choose={reconcile} busy={busy} />}
              {b.audit.status === "finalizing" && (
                <div className={`${panel} mb-4`}>
                  <h2 className="font-bold">Preparing the PDF</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    The saved answers and attachments are being checked and added to the report. Photo-heavy
                    audits can take a few minutes. This page will update when it is ready.
                  </p>
                  <button
                    className={`${button} mt-3`}
                    disabled={busy || !online || otherTab}
                    onClick={complete}
                  >
                    Check / retry report
                  </button>
                </div>
              )}
              {review ? (
                <AuditReview
                  bundle={b}
                  nextStore={!reportOpen && nextStoreButton}
                  doc={doc}
                  score={score}
                  progress={progress}
                  issues={issues}
                  recommendations={recommendations}
                  goToDetail={goToDetail}
                  navigate={navigate}
                  online={online}
                  busy={busy}
                  revise={revise}
                  publish={publishToStore}
                  saveMessage={
                    !canFinish &&
                    (!online ? (
                      <p className="studio-notice">Reconnect to sync and finish the audit.</p>
                    ) : status === "Needs attention" ? (
                      <button className={button} onClick={() => setToolsOpen(true)}>
                        Check save status
                      </button>
                    ) : (
                      !readOnly && (
                        <p role="status">{describeUpload(uploadProgress) || "Waiting for your changes to sync…"}</p>
                      )
                    ))
                  }
                />
              ) : (
                <>
                  {active.checks.length === 0 && (
                    <SectionHeading
                      key={`heading-${section}`}
                      active={active}
                      count={steps.length}
                      score={score}
                      progress={progress}
                    />
                  )}
                  {staffStep && staffPanel}
                  {section > 0 && section <= 3 && (
                    <VisitSections
                      key={`visit-${section}`}
                      page={section}
                      doc={doc}
                      template={template}
                      update={update}
                      onChange={site}
                      returnToInterview={
                        returnInterview
                          ? () => {
                              navigate(STAFF_STEP);
                              setResumeInterview(returnInterview);
                            }
                          : undefined
                      }
                      readOnly={readOnly}
                      evidence={evidence}
                      navigate={navigate}
                    />
                  )}
                  {active.checks.length > 0 && (
                    <Checks
                      key={`${section}:${destination?.target || ""}`}
                      active={active}
                      auditId={b.audit.id}
                      doc={doc}
                      template={template}
                      readOnly={readOnly}
                      score={score}
                      issues={issues}
                      progress={progress}
                      answer={answer}
                      update={update}
                      evidence={evidence}
                      interviews={id => openInterviews(undefined, id)}
                      navigate={navigate}
                    />
                  )}
                  {!staffStep && <VisitFireDetails key={section} page={section} doc={doc} disabled={readOnly} update={update} />}
                  {section === 17 && (
                    <SignOffSection
                      doc={doc}
                      template={template}
                      navigate={navigate}
                      update={update}
                      readOnly={readOnly}
                      evidence={evidence}
                    />
                  )}
                </>
              )}
            </div>
          </div>
          <AuditNavigation
            page={review ? 0 : position + 1}
            last={last}
            completed={completed}
            issues={issues.length}
            returning={!!returnInterview}
            sections={() => setIndexOpen(true)}
            previous={() =>
              review ? navigate(section) : position === 0 ? void leave() : navigate(steps[position - 1].page)
            }
            blocked={busy || (review && (completed ? !online : !issues.length && !canFinish))}
            next={() => {
              if (returnInterview) {
                navigate(STAFF_STEP);
                setResumeInterview(returnInterview);
              } else if (!review) navigate(steps[position + 1]?.page ?? 0);
              else if (completed) setReportOpen(true);
              else if (issues.length) goToDetail(issues[0]);
              else if (canFinish) setConfirmFinish(true);
            }}
          />
        </div>
      </div>
    </div>
  );
}
