"use client";

import { useId, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { GrowingTextarea } from "./growing-textarea";

export const button = "studio-button";
export const primary = "studio-button studio-primary";
export const input = "studio-input";
export const panel = "studio-panel";

export function Field({
  label,
  value,
  onChange,
  multiline = false,
  type = "text",
  disabled = false,
  hint,
  placeholder,
  fieldId,
  required,
  rows = 2,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  multiline?: boolean;
  type?: string;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  fieldId?: string;
  required?: boolean;
  rows?: number;
  maxLength?: number;
}) {
  const id = useId();
  const control = {
    id: fieldId || id,
    className: input,
    disabled,
    value,
    placeholder,
    required,
    maxLength: maxLength ?? 12000,
    "aria-describedby": hint ? `${id}-hint` : undefined,
  };
  return (
    <div className="studio-field">
      <label htmlFor={control.id}>{label}</label>
      {hint && (
        <details className="studio-hint">
          <summary aria-label={`What to record: ${label}`}>
            <HelpCircle size={17} aria-hidden="true" />
          </summary>
          <p id={`${id}-hint`}>{hint}</p>
        </details>
      )}
      {multiline ? (
        <GrowingTextarea {...control} rows={rows} onChange={e => onChange(e.target.value)} />
      ) : (
        <input {...control} type={type} onChange={e => onChange(e.target.value)} />
      )}
    </div>
  );
}

export function ConfirmAction({
  title,
  children,
  confirm,
  cancel = "Go back",
  onClose,
  onConfirm,
  destructive = false,
}: {
  title: string;
  children: ReactNode;
  confirm: string;
  cancel?: string;
  onClose: () => void;
  onConfirm: () => void;
  destructive?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="studio-surface studio-confirm">
        <DialogTitle className="pr-6 text-xl leading-tight">{title}</DialogTitle>
        <DialogDescription asChild>
          <div className="text-sm leading-6 text-slate-600">{children}</div>
        </DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={button} onClick={onClose}>
            {cancel}
          </button>
          <button
            type="button"
            className={destructive ? "studio-button studio-danger" : primary}
            onClick={onConfirm}
          >
            {confirm}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
