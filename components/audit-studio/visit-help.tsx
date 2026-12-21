"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, ChevronRight, PlayCircle, FileDown } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { visitChapters, chapterDuration, visitDuration } from "@/lib/audit-studio/visit-chapters";
import { button, primary } from "./controls";

export function VisitHelp({ online, inVisit = false }: { online: boolean; inVisit?: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number>();
  const [error, setError] = useState(false);
  const [playAll, setPlayAll] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const lastChapter = useRef<number>();
  const indexList = useRef<HTMLOListElement>(null);
  const chapter = selected === undefined ? undefined : visitChapters[selected];
  const change = (index?: number, continuous = false) => {
    setError(false);
    setPlayAll(continuous);
    if (index !== undefined) lastChapter.current = index;
    setSelected(index);
  };
  useEffect(() => {
    if (!open) return;
    if (chapter) {
      content.current?.scrollTo(0, 0);
      if (document.activeElement !== player.current) title.current?.focus({ preventScroll: true });
    } else if (lastChapter.current !== undefined)
      indexList.current?.querySelectorAll("button")[lastChapter.current]?.focus();
  }, [chapter, open]);

  useEffect(() => {
    if (!online) setPlayAll(false);
    // Keep the same player between chapters. Browsers that require another
    // gesture still expose the native play and full-screen controls.
    if (open && online && playAll && chapter) void player.current?.play().catch(() => {});
  }, [open, online, chapter, playAll]);

  return (
    <Sheet
      open={open}
      onOpenChange={value => {
        setOpen(value);
        if (!value) {
          change();
          lastChapter.current = undefined;
        }
      }}
    >
      <SheetTrigger asChild>
        <button className={`${button} studio-guide-link${inVisit ? " w-full" : ""}`} type="button">
          <BookOpen size={17} aria-hidden />
          Visit guide
        </button>
      </SheetTrigger>
      <SheetContent
        className="studio-surface studio-sheet studio-visit-help"
        onOpenAutoFocus={event => {
          event.preventDefault();
          title.current?.focus({ preventScroll: true });
        }}
      >
        <header className="studio-sheet-header">
          <SheetTitle ref={title} tabIndex={-1}>
            {chapter?.title || "Visit guide"}
          </SheetTitle>
          <SheetDescription>
            {selected === undefined
              ? "Follow a practice audit or pick the part you need."
              : `Chapter ${selected + 1} of ${visitChapters.length} · ${playAll ? "Playing all chapters" : "Practice audit"}`}
          </SheetDescription>
        </header>
        <div
          ref={content}
          className="studio-sheet-body"
          tabIndex={chapter ? 0 : undefined}
          role="region"
          aria-label={chapter ? "Video and written steps" : "Guide chapters"}
        >
          {!online && (
            <p className="studio-notice mb-4">
              The written steps work offline. Reconnect for videos and the PDF.
            </p>
          )}
          {chapter ? (
            <>
              {online && !error && (
                <video
                  ref={player}
                  aria-label={`${chapter.title} walkthrough with captions`}
                  preload="metadata"
                  controls
                  playsInline
                  onError={() => {
                    setError(true);
                    setPlayAll(false);
                  }}
                  onEnded={() => {
                    if (playAll && selected !== undefined && selected + 1 < visitChapters.length)
                      change(selected + 1, true);
                    else setPlayAll(false);
                  }}
                  src={`/api/audit-studio/guide/${chapter.id}.mp4#t=0.1`}
                />
              )}
              {online && error && (
                <p role="status" className="studio-notice mb-4">
                  The video couldn’t load. You can follow the steps below.
                  <button className="ml-2 min-h-11 font-semibold underline" onClick={() => setError(false)}>
                    Try again
                  </button>
                </p>
              )}
              <ol className="studio-panel studio-guide-steps">
                {chapter.steps.map((step, index) => (
                  <li key={step}>
                    <span aria-hidden>{index + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              {online && (
                <div className="studio-guide-actions">
                  <button type="button" className={primary} onClick={() => change(0, true)}>
                    <PlayCircle size={20} aria-hidden />
                    Play all chapters · {visitDuration}
                  </button>
                  <a
                    className={button}
                    href="/api/audit-studio/guide/visit-guide.pdf"
                    download="Audit-Studio-Visit-Guide.pdf"
                  >
                    <FileDown size={17} aria-hidden />
                    Download guide (PDF)
                  </a>
                </div>
              )}
              <ol ref={indexList} className="studio-panel studio-guide-index">
                {visitChapters.map((item, index) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => change(index)}>
                      <span className="studio-step">{String(index + 1).padStart(2, "0")}</span>
                      <span>
                        <strong>{item.title}</strong>
                        <small>
                          {item.topics}
                          {online ? ` · ${chapterDuration(item.seconds)}` : ""}
                        </small>
                      </span>
                      {online ? <PlayCircle size={21} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
        <footer className="studio-sheet-footer flex gap-2">
          {chapter && (
            <button className={`${button} flex-1`} onClick={() => change()}>
              <ArrowLeft size={16} aria-hidden />
              All chapters
            </button>
          )}
          {selected !== undefined && selected + 1 < visitChapters.length ? (
            <button className={`${primary} flex-1`} onClick={() => change(selected + 1, playAll)}>
              Next chapter
              <ChevronRight size={16} aria-hidden />
            </button>
          ) : (
            <button
              className={`${primary} flex-1`}
              onClick={() => {
                setOpen(false);
                change();
                lastChapter.current = undefined;
              }}
            >
              {inVisit ? "Back to tools" : "Close guide"}
            </button>
          )}
        </footer>
      </SheetContent>
    </Sheet>
  );
}
