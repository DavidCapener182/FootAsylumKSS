import { Check } from "lucide-react";
import type { SignOffStage } from "@/lib/fra-pilot/sign-off-progress";

export function SignOffProgress({ stage }: { stage: SignOffStage }) {
  const finished = stage === "issued" || stage === "reviewed";
  const current = finished ? 2 : ["confirm", "sign", "ready"].includes(stage) ? 1 : 0;
  const labels = ["Preview PDF", "Confirm & sign", stage === "reviewed" ? "Signed review" : "Signed result"];
  return (
    <ol aria-label="FRA sign-off progress" className="fra-sign-progress">
      {labels.map((label, index) => {
        const complete = index < current || finished;
        return (
          <li key={label} aria-current={index === current ? "step" : undefined} data-complete={complete}>
            <span aria-hidden>{complete ? <Check size={15} strokeWidth={3} /> : index + 1}</span>
            <span>
              {label}
              {complete && <span className="sr-only"> complete</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
