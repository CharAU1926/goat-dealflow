"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, Loader2 } from "lucide-react";
import { confirmStillActive } from "@/app/actions/freshness";

const formatDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/Nicosia" }).format(new Date(iso));

type FreshnessCardProps = { lastConfirmedAt: string | null; isStale: boolean; context: "startup" | "profile" };

export default function FreshnessCard({ lastConfirmedAt, isStale, context }: FreshnessCardProps) {
  const [confirmedAt, setConfirmedAt] = useState(lastConfirmedAt);
  const [stale, setStale] = useState(isStale);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function confirm() {
    setError("");
    startTransition(async () => {
      const result = await confirmStillActive();
      if (result.success) {
        setConfirmedAt(result.confirmedAt);
        setStale(false);
      } else setError(result.error);
    });
  }

  return (
    <section aria-label="Profile freshness" className={`mb-5 flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between ${stale ? "border-amber-300/25 bg-amber-300/5" : "border-white/10 bg-slate-900"}`}>
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Profile freshness</p>
        <p className="mt-1 text-sm text-white">Last confirmed active: {confirmedAt ? formatDate(confirmedAt) : "Not yet confirmed"}</p>
        <p className="mt-1 text-xs leading-5 text-slate-400">
          {stale ? "Your profile is marked stale and is hidden until you confirm it." : context === "startup" ? "Reconfirm regularly so your startup stays in the investor deal deck." : "Reconfirm regularly so you stay visible in co-founder search."}
        </p>
        {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}
      </div>
      <button type="button" onClick={confirm} disabled={pending} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 disabled:opacity-60">
        {pending ? <Loader2 size={14} className="animate-spin" /> : <BadgeCheck size={14} />}
        ✓ Confirm Still Active &amp; Raising
      </button>
    </section>
  );
}
