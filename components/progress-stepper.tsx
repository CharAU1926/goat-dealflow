import Link from "next/link";
import { Check } from "lucide-react";
import type { StepperStep } from "@/lib/progress";

const circleClass = {
  done: "border-emerald-400 bg-emerald-400 text-slate-950",
  current: "border-emerald-400 bg-emerald-400/10 text-emerald-300",
  review: "border-amber-300/60 bg-amber-300/10 text-amber-200",
  upcoming: "border-white/15 text-slate-500",
} as const;

export function ProgressStepper({ steps, label }: { steps: StepperStep[]; label: string }) {
  return (
    <nav aria-label={label} className="mb-6 mt-2">
      <ol className="grid gap-3 sm:grid-cols-3">
        {steps.map((step, index) => {
          const body = (
            <>
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${circleClass[step.state]}`}>
                {step.state === "done" ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className={`block truncate text-xs font-semibold ${step.state === "upcoming" ? "text-slate-500" : "text-white"}`}>{step.label}</span>
                <span className={`block truncate text-[11px] ${step.state === "review" ? "text-amber-200" : step.state === "done" ? "text-emerald-300" : "text-slate-500"}`}>{step.detail}</span>
              </span>
            </>
          );
          const className = `flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${step.state === "current" ? "border-emerald-400/40 bg-emerald-400/5" : "border-white/10"}`;
          return (
            <li key={step.label} aria-current={step.state === "current" || step.state === "review" ? "step" : undefined}>
              {step.href ? <Link href={step.href} className={`${className} hover:border-white/25`}>{body}</Link> : <div className={className}>{body}</div>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
