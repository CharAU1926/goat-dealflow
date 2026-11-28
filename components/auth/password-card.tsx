"use client";

import { useState } from "react";
import { Check, Loader2, LockKeyhole } from "lucide-react";
import { setPassword } from "@/app/actions/auth";

const inputClass = "min-h-11 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 text-sm text-white outline-none transition-colors placeholder:text-slate-600 focus:border-emerald-400/60";

export default function PasswordCard() {
  const [open, setOpen] = useState(false);
  const [password, setPasswordValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const response = await setPassword({ password, confirm });
      if (response.success) {
        setDone(true);
        setPasswordValue("");
        setConfirm("");
      } else {
        setError(response.error);
      }
    } catch (submissionError) {
      console.error("Set password failed", submissionError);
      setError("We couldn't save your password. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="mb-5 flex items-center gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-100">
        <Check size={16} strokeWidth={3} aria-hidden="true" /> Password saved. Next time, sign in instantly with your email and password.
      </div>
    );
  }

  return (
    <div className="mb-5 rounded-2xl border border-indigo-400/20 bg-indigo-400/5 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <LockKeyhole size={18} className="mt-0.5 shrink-0 text-indigo-300" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-white">Set a password for 1-click return access next time</p>
            <p className="mt-1 text-sm leading-6 text-slate-400">Set a password to sign in instantly whenever you return.</p>
          </div>
        </div>
        {!open && <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-400/50 hover:text-emerald-300">Set password</button>}
      </div>
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2" noValidate>
          <div>
            <label htmlFor="new-password" className="mb-2 block text-xs font-medium text-slate-400">New password (10+ characters)</label>
            <input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPasswordValue(event.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="confirm-password" className="mb-2 block text-xs font-medium text-slate-400">Confirm password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} className={inputClass} />
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-400 px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 disabled:opacity-40">
              {pending && <Loader2 size={15} className="animate-spin" />} Save password
            </button>
            <button type="button" onClick={() => { setOpen(false); setError(""); }} className="text-xs text-slate-500 underline decoration-slate-700 underline-offset-4 hover:text-slate-300">Not now</button>
          </div>
          {error && <p role="alert" className="text-xs text-rose-300 sm:col-span-2">{error}</p>}
        </form>
      )}
    </div>
  );
}
