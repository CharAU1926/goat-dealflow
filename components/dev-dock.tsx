"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Database, Loader2, LogOut, Wrench, X } from "lucide-react";
import { devLoginAs, devSeedTestData, devSignOut, devWhoAmI, type DevActionResult, type DevWhoAmI } from "@/app/actions/dev-auth";
import { DEV_NAV_LINKS, DEV_PERSONAS, DEV_PERSONA_LABELS, isDevDockEnabled, type DevPersona } from "@/lib/dev-dock";

const buttonClass = "flex min-h-9 w-full items-center gap-2 rounded-lg border border-white/10 px-3 text-left text-xs font-medium text-slate-200 transition-colors hover:border-emerald-400/40 hover:text-emerald-300 disabled:cursor-wait disabled:opacity-60";
const sectionTitle = "mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500";

// Local testing aid. Rendered only in development (or when NEXT_PUBLIC_SHOW_DEV_DOCK=true);
// the server actions it calls enforce their own guard as well.
export default function DevDock() {
  const enabled = isDevDockEnabled();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<DevActionResult | null>(null);
  const [me, setMe] = useState<DevWhoAmI>(null);
  const [meLoaded, setMeLoaded] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    devWhoAmI()
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setMeLoaded(true));
  }, [enabled]);

  if (!enabled) return null;

  function run(key: string, action: () => Promise<DevActionResult>, navigate: boolean) {
    setResult(null);
    setBusy(key);
    startTransition(async () => {
      try {
        const outcome = await action();
        setResult(outcome);
        if (outcome.success) {
          // A full navigation guarantees the proxy and server components see the new session cookie.
          if (navigate && outcome.redirectTo) window.location.assign(outcome.redirectTo);
          else devWhoAmI().then(setMe).catch(() => setMe(null));
        }
      } catch (error) {
        setResult({ success: false, error: error instanceof Error ? error.message : "Action failed." });
      } finally {
        setBusy(null);
      }
    });
  }

  const login = (persona: DevPersona) => run(persona, () => devLoginAs(persona), true);

  return (
    <div className="fixed bottom-4 right-4 z-[70] flex flex-col items-end gap-2 font-sans">
      {open && (
        <div role="dialog" aria-label="Developer tools" className="w-72 max-w-[calc(100vw-2rem)] space-y-4 rounded-2xl border border-amber-300/20 bg-slate-900/95 p-4 shadow-2xl shadow-black/60 backdrop-blur">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-amber-200">Dev dock</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close developer tools" className="text-slate-500 hover:text-white"><X size={14} /></button>
          </div>

          <p role="status" className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
            {!meLoaded ? "Checking session…" : me ? (<><span className="block truncate font-medium text-white">{me.email}</span><span className="text-emerald-300">{me.role ?? "no role yet"}</span></>) : "Signed out"}
          </p>

          <section aria-label="Navigate">
            <p className={sectionTitle}>Go to</p>
            <nav className="grid gap-1">
              {DEV_NAV_LINKS.map((link) => (
                <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined} className={`rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-white/5 hover:text-white ${pathname === link.href ? "bg-emerald-400/10 text-emerald-300" : "text-slate-300"}`}>
                  {link.label}
                </Link>
              ))}
            </nav>
          </section>

          <section aria-label="Role switcher">
            <p className={sectionTitle}>Role switcher</p>
            <div className="grid gap-1.5">
              {DEV_PERSONAS.map((persona) => (
                <button key={persona} type="button" disabled={pending} onClick={() => login(persona)} className={buttonClass}>
                  {busy === persona && <Loader2 size={12} className="animate-spin" />}{DEV_PERSONA_LABELS[persona]}
                </button>
              ))}
              <button type="button" disabled={pending} onClick={() => run("signout", devSignOut, true)} className={buttonClass}>
                {busy === "signout" ? <Loader2 size={12} className="animate-spin" /> : <LogOut size={12} />}Sign Out
              </button>
            </div>
          </section>

          <section aria-label="Test data">
            <p className={sectionTitle}>Test data</p>
            <button type="button" disabled={pending} onClick={() => run("seed", devSeedTestData, false)} className={buttonClass}>
              {busy === "seed" ? <Loader2 size={12} className="animate-spin" /> : <Database size={12} />}Seed 20 Founders + 6 Startups
            </button>
          </section>

          {result && (
            <p role="alert" className={`text-xs leading-5 ${result.success ? "text-emerald-300" : "text-rose-300"}`}>{result.success ? result.message : result.error}</p>
          )}
        </div>
      )}

      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label="Toggle developer tools" className="flex h-10 items-center gap-2 rounded-full border border-amber-300/30 bg-slate-900/95 px-4 text-xs font-semibold text-amber-200 shadow-lg shadow-black/40 backdrop-blur transition-colors hover:border-amber-300/60">
        <Wrench size={14} />Dev
      </button>
    </div>
  );
}
