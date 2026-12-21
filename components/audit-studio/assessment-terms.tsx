"use client";

import { useState } from "react";
import { ChevronRight, FileText } from "lucide-react";
import { EvidenceViewer } from "./evidence-viewer";

export function AssessmentTerms() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <p className="mb-4 text-sm leading-6 text-[var(--studio-text)]">
        You can read the terms here. They’ll appear in the report automatically.
      </p>
      <button type="button" className="studio-document" onClick={() => setOpen(true)}>
        <FileText aria-hidden size={24} />
        <span>
          Assessment terms and improvement cycle<small>Read PDF</small>
        </span>
        <ChevronRight aria-hidden size={18} />
      </button>
      <EvidenceViewer
        open={open}
        onOpenChange={setOpen}
        title="Assessment terms"
        label="Assessment terms and improvement cycle"
        url="/api/audit-studio/reference/introduction"
      />
    </div>
  );
}
