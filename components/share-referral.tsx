"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { createReferral, markStaleProfiles } from "@/app/actions/referrals";
import { SOURCE_LABELS } from "@/lib/referrals";

// A copy-to-clipboard button for a partner link. Only the opaque `?ref=` id is ever in the URL.
export function CopyReferralLink({ referralId }: { referralId: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    const link = `${window.location.origin}/?ref=${referralId}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", link);
    }
  }

  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-emerald-400/40 hover:text-emerald-300">
      {copied ? <Check size={12} /> : <Copy size={12} />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

// Lightweight generator: pick a partner (or type one) and mint a new tracked link.
export default function ShareReferral() {
  const [label, setLabel] = useState<string>(SOURCE_LABELS[0]);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function generate() {
    setError("");
    setCreated(null);
    startTransition(async () => {
      const result = await createReferral({ sourceLabel: custom.trim() || label });
      if (result.success) setCreated(result.id);
      else setError(result.error);
    });
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
      <p className="flex items-center gap-2 text-sm font-medium text-white"><Link2 size={14} className="text-emerald-300" />New partner link</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <select aria-label="Partner" value={label} onChange={(event) => setLabel(event.target.value)} className="h-10 rounded-lg border border-white/10 bg-slate-950 px-3 text-sm text-slate-100">
          {SOURCE_LABELS.map((source) => <option key={source}>{source}</option>)}
        </select>
        <input aria-label="Custom partner name" value={custom} onChange={(event) => setCustom(event.target.value)} maxLength={60} placeholder="Or a new partner name" className="h-10 flex-1 rounded-lg border border-white/10 bg-slate-950 px-3 text-sm text-slate-100 placeholder:text-slate-600" />
        <button type="button" onClick={generate} disabled={pending} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 disabled:opacity-60">
          {pending && <Loader2 size={14} className="animate-spin" />}Generate link
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
      {created && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-300" role="status">
          <code className="rounded bg-slate-950 px-2 py-1 text-emerald-200">/?ref={created}</code>
          <CopyReferralLink referralId={created} />
        </div>
      )}
    </div>
  );
}

// Operator control for profile freshness: hide anything not reconfirmed within the chosen window.
export function MarkStaleControl() {
  const [days, setDays] = useState(30);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function run() {
    setMessage("");
    startTransition(async () => {
      const result = await markStaleProfiles({ days });
      setMessage(result.success ? `Marked ${result.startups} startup(s) and ${result.cofounders} founder profile(s) as stale.` : result.error);
    });
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
      <p className="text-sm font-medium text-white">Profile freshness</p>
      <p className="mt-1 text-xs leading-5 text-slate-400">Stale startups leave the investor deal deck until the founder reconfirms.</p>
      <div className="mt-3 flex items-center gap-2 text-xs text-slate-300">
        <label htmlFor="stale-days">Not confirmed in</label>
        <input id="stale-days" type="number" min={7} max={365} value={days} onChange={(event) => setDays(Number(event.target.value))} className="h-9 w-20 rounded-lg border border-white/10 bg-slate-950 px-2 text-sm text-slate-100" />
        <span>days</span>
        <button type="button" onClick={run} disabled={pending} className="ml-2 inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-emerald-400/40 hover:text-emerald-300 disabled:opacity-60">
          {pending && <Loader2 size={12} className="animate-spin" />}Mark stale
        </button>
      </div>
      {message && <p role="status" className="mt-3 text-xs text-slate-300">{message}</p>}
    </div>
  );
}
