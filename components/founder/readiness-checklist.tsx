import Link from "next/link";
import { Check } from "lucide-react";

const ITEMS = [
  { id: "profile", label: "Founder profile is complete and submitted", href: "/founder/profile" },
  { id: "company", label: "Chose Student Venture or Registered Company", href: "/founder/startup" },
  { id: "fields", label: "Name, one-liner, sectors, location and funding target filled in", href: "/founder/startup" },
  { id: "traction", label: "Non-financial traction signal added", href: "/founder/startup" },
  { id: "evidence", label: "Evidence document uploaded (PDF for registry extracts)", href: "/founder/startup" },
  { id: "declarations", label: "Safe claims declaration and active raise confirmation accepted", href: "/founder/startup" },
  { id: "submitted", label: "Startup submitted for operator review", href: "/founder/startup" },
] as const;

export type ReadinessItem = (typeof ITEMS)[number]["id"];

export default function ReadinessChecklist({ done }: { done: ReadinessItem[] }) {
  return (
    <section aria-label="Readiness checklist" className="rounded-2xl border border-white/10 bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Your checklist</h2>
        <span className="text-xs text-slate-400">{done.length} of {ITEMS.length} done</span>
      </div>
      <ul className="mt-3 divide-y divide-white/5">
        {ITEMS.map(({ id, label, href }) => {
          const checked = done.includes(id);
          return (
            <li key={id} className="flex items-center gap-3 py-2.5">
              <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${checked ? "border-emerald-400 bg-emerald-400 text-slate-950" : "border-white/20 text-transparent"}`}>
                <Check size={12} strokeWidth={3} />
              </span>
              <span className={`flex-1 text-sm ${checked ? "text-slate-500" : "text-slate-200"}`}>{label}<span className="sr-only">{checked ? " (done)" : " (not done)"}</span></span>
              <Link href={href} className="shrink-0 text-xs text-slate-500 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-emerald-300">Open</Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
