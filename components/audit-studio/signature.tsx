"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { CheckCircle2, PenLine, RotateCcw, Trash2 } from "lucide-react";

type Point = { x: number; y: number };

function point(event: PointerEvent<HTMLCanvasElement>): Point {
  const c = event.currentTarget;
  const bounds = c.getBoundingClientRect();
  return {
    x: ((event.clientX - bounds.left) * c.width) / bounds.width,
    y: ((event.clientY - bounds.top) * c.height) / bounds.height,
  };
}

export function Signature({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ id: number; last: Point; changed: boolean }>();
  const rendered = useRef("");
  const [history, setHistory] = useState<string[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [redraw, setRedraw] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    const c = canvas.current;
    const context = c?.getContext("2d");
    // The canvas already contains the stroke we just saved. Redrawing the PNG
    // after every pointerup can erase a second stroke started while it decodes.
    if (!c || !context || rendered.current === value) return;
    context.clearRect(0, 0, c.width, c.height);
    setError(false);
    if (!value) {
      rendered.current = "";
      return;
    }
    const image = new Image();
    image.onload = () => {
      context.drawImage(image, 0, 0, c.width, c.height);
      rendered.current = value;
    };
    image.onerror = () => setError(true);
    image.src = value;
    return () => {
      image.onload = image.onerror = null;
    };
  }, [value, redraw]);

  const save = (next: string) => {
    setHistory(previous => [...previous.slice(-9), value]);
    onChange(next);
  };
  const end = (event: PointerEvent<HTMLCanvasElement>, cancelled = false) => {
    const current = stroke.current;
    if (!current || current.id !== event.pointerId) return;
    stroke.current = undefined;
    setDrawing(false);
    if (!current.changed) return;
    if (disabled || cancelled) {
      rendered.current = "cancelled";
      setRedraw(n => n + 1);
      return;
    }
    const next = event.currentTarget.toDataURL("image/png");
    rendered.current = next;
    save(next);
  };

  return (
    <div className="studio-signature">
      <div className="studio-signature-label">
        <strong>{label}</strong>
        {!!value && !error && (
          <span>
            <CheckCircle2 size={16} aria-hidden /> Signed
          </span>
        )}
      </div>
      <div className="studio-pad" data-disabled={disabled}>
        {!value && !drawing && (
          <span aria-hidden>
            {disabled ? (
              "No signature"
            ) : (
              <>
                <PenLine size={17} /> Sign here
              </>
            )}
          </span>
        )}
        <canvas
          ref={canvas}
          width={600}
          height={180}
          aria-label={`${label} drawing area`}
          onPointerDown={event => {
            if (disabled || stroke.current || event.button !== 0 || rendered.current !== value) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            stroke.current = { id: event.pointerId, last: point(event), changed: false };
            setDrawing(true);
          }}
          onPointerMove={event => {
            const current = stroke.current;
            if (disabled || !current || current.id !== event.pointerId) return;
            const ctx = event.currentTarget.getContext("2d");
            const next = point(event);
            if (!ctx || (next.x === current.last.x && next.y === current.last.y)) return;
            ctx.beginPath();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = "#17291f";
            ctx.lineCap = "round";
            ctx.moveTo(current.last.x, current.last.y);
            ctx.lineTo(next.x, next.y);
            ctx.stroke();
            current.last = next;
            current.changed = true;
          }}
          onPointerUp={event => end(event)}
          onPointerCancel={event => end(event, true)}
          onLostPointerCapture={event => end(event, true)}
        />
      </div>
      {error && (
        <p role="alert" className="studio-error">
          This signature couldn’t be displayed. Clear it to sign again.
        </p>
      )}
      {!disabled && (
        <div className="studio-ink-actions">
          <button
            type="button"
            disabled={!history.length || drawing}
            aria-label={`Undo last change to ${label}`}
            onClick={() => {
              onChange(history[history.length - 1]);
              setHistory(h => h.slice(0, -1));
            }}
          >
            <RotateCcw size={15} /> Undo
          </button>
          <button
            type="button"
            disabled={!value || drawing}
            aria-label={`Clear ${label}`}
            onClick={() => save("")}
          >
            <Trash2 size={15} /> Clear
          </button>
        </div>
      )}
    </div>
  );
}
