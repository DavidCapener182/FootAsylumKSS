"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2, RefreshCw, ZoomIn, ZoomOut } from "lucide-react";
import { SavedFraPdfViewer as PdfViewer, type PdfPageControls } from "@/components/fra/saved-fra-pdf-viewer";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { button, primary } from "./controls";

function PageControls({
  page,
  total,
  loading,
  goToPage,
  zoom,
  toggleZoom,
}: PdfPageControls & {
  zoom: boolean;
  toggleZoom: () => void;
}) {
  return (
    <div className="studio-pdf-controls" role="group" aria-label="PDF controls">
      <button aria-label="Previous page" disabled={loading || page <= 1} onClick={() => goToPage(page - 1)}>
        <ChevronLeft size={20} />
      </button>
      <label>
        Page
        <input
          key={page}
          aria-label="PDF page number"
          inputMode="numeric"
          type="text"
          defaultValue={page}
          disabled={!total || loading}
          onFocus={e => e.currentTarget.select()}
          onKeyDown={e => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={e => {
            const value = Number(e.currentTarget.value);
            if (Number.isInteger(value) && value >= 1 && value <= total) goToPage(value);
            else e.currentTarget.value = String(page);
          }}
        />
        <span>of {total || "…"}</span>
      </label>
      <button aria-label="Next page" disabled={loading || page >= total} onClick={() => goToPage(page + 1)}>
        <ChevronRight size={20} />
      </button>
      <button aria-label={zoom ? "Fit page to width" : "Enlarge page"} disabled={!total} onClick={toggleZoom}>
        {zoom ? <ZoomOut size={19} /> : <ZoomIn size={19} />}
      </button>
    </div>
  );
}

type ViewerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  url: string;
  file?: Blob;
  label: string;
  title?: string;
  downloadName?: string;
  closeLabel?: string;
  onPdfReady?: () => void;
  actions?: ReactNode;
};

export function EvidenceViewer({
  open,
  onOpenChange,
  url,
  file,
  label,
  title = "Audit evidence",
  closeLabel = "Back to audit",
  onPdfReady,
  downloadName,
  actions,
}: ViewerProps) {
  const [media, setMedia] = useState<{ url: string; pdf: boolean }>();
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let objectUrl = "";
    setMedia(undefined);
    setError("");
    setZoom(false);
    void (async () => {
      try {
        const response = file
          ? undefined
          : await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (response && !response.ok) throw new Error();
        const blob = file || (await response!.blob());
        if (controller.signal.aborted) return;
        const pdf = blob.type.startsWith("application/pdf");
        if (!blob.size || (!pdf && !blob.type.startsWith("image/"))) throw new Error();
        objectUrl = URL.createObjectURL(blob);
        setMedia({ url: objectUrl, pdf });
      } catch {
        if (!controller.signal.aborted)
          setError(
            navigator.onLine
              ? "This file couldn’t be opened. Please try again."
              : "Reconnect to open this file.",
          );
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, url, file, retry]);

  const toggleZoom = () => setZoom(value => !value);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="studio-surface studio-sheet studio-viewer sm:w-[900px] sm:max-w-[95vw]"
        onInteractOutside={event => event.preventDefault()}
      >
        <header className="studio-sheet-header">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription title={label}>{label}</SheetDescription>
        </header>
        <div className="studio-media" data-zoom={zoom}>
          {error ? (
            <div className="studio-file-status">
              <p role="alert">{error}</p>
              <button className={button} onClick={() => setRetry(n => n + 1)}>
                <RefreshCw size={16} />
                Try again
              </button>
            </div>
          ) : !media ? (
            <p role="status" className="studio-file-status">
              <Loader2 className="motion-safe:animate-spin" size={22} />
              Opening file…
            </p>
          ) : media.pdf ? (
            <PdfViewer
              url={media.url}
              label={label}
              onPageReady={onPdfReady}
              renderControls={props => <PageControls {...props} zoom={zoom} toggleZoom={toggleZoom} />}
            />
          ) : (
            <div className="studio-full-photo">
              <button
                type="button"
                aria-label={zoom ? "Fit photo to screen" : "Enlarge photo"}
                onClick={toggleZoom}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- Local object URL for private, offline evidence. */}
                <img
                  src={media.url}
                  alt={label}
                  onError={() =>
                    setError("This browser couldn’t display the image. Your attachment is still saved.")
                  }
                />
              </button>
            </div>
          )}
        </div>
        <footer className="studio-sheet-footer">
          {actions && <div className="studio-media-actions">{actions}</div>}
          <div className="studio-download">
            <SheetClose asChild>
              <button type="button" className={button}>
                {closeLabel}
              </button>
            </SheetClose>
            {downloadName && media?.pdf && (
              <a href={media.url} download={downloadName} className={primary}>
                <Download size={17} /> Download PDF
              </a>
            )}
          </div>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
