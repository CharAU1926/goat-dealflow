"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useMotionValue, useTransform } from "framer-motion";
import { ArrowUpRight, Bookmark, Check, Loader2, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { flagDeckDeal, passDeckDeal, resetPassedDeals, undoDeckDecision, type DeckActionResult, type ResetPassedResult } from "@/app/actions/deck";
import { formatFunding, stageLabel, type StartupTeaser } from "@/lib/startups";
import { cardVariants, flashVariants, isDeckKeyEvent, swipeDecision, type SwipeDirection } from "@/lib/swipe";

type Toast = { id: number; kind: "success" | "error"; text: string; undo?: StartupTeaser; saved?: boolean };

export default function DeckTriage({ initialDeals, loadError, hasHistory }: { initialDeals: StartupTeaser[]; loadError: boolean; hasHistory: boolean }) {
  // Companies decided in this visit. The queue is derived from the server's list, so restored
  // companies appear as soon as the server sends them again.
  const [decided, setDecided] = useState<ReadonlySet<string>>(new Set());
  const queue = initialDeals.filter((candidate) => !decided.has(candidate.id));
  const total = queue.length + decided.size;
  const [direction, setDirection] = useState<SwipeDirection>("pass");
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | null>(null);
  const counter = useRef(0);
  // True while a card is animating out, so keys and double taps cannot hit the next card by mistake.
  const locked = useRef(false);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  function notify(kind: Toast["kind"], text: string, extra: Pick<Toast, "undo" | "saved"> = {}) {
    if (timer.current) window.clearTimeout(timer.current);
    counter.current += 1;
    setToast({ id: counter.current, kind, text, ...extra });
    timer.current = window.setTimeout(() => setToast(null), extra.undo ? 7000 : 3200);
  }

  const setDecision = (id: string, isDecided: boolean) =>
    setDecided((current) => {
      const next = new Set(current);
      if (isDecided) next.add(id);
      else next.delete(id);
      return next;
    });

  // Animates the card out immediately and records in the background; a failure puts the card back on top.
  function triage(deal: StartupTeaser, kind: SwipeDirection) {
    if (locked.current) return;
    locked.current = true;
    setDirection(kind);
    setDecision(deal.id, true);
    setToast(null);
    (kind === "flag" ? flagDeckDeal : passDeckDeal)({ startupId: deal.id })
      .catch((): DeckActionResult => ({ success: false, error: "Something went wrong. Please try again." }))
      .then((result) => {
        if (result.success) {
          // Undo is offered only once the decision is stored, so it cannot race the save.
          notify("success", kind === "flag" ? "Saved to Pipeline" : `Passed on ${deal.name}`, { undo: deal, saved: kind === "flag" });
          return;
        }
        setDecision(deal.id, false);
        notify("error", result.error);
      });
  }

  async function undo(deal: StartupTeaser) {
    setToast(null);
    const result = await undoDeckDecision({ startupId: deal.id }).catch((): DeckActionResult => ({ success: false, error: "We couldn't undo that. Please try again." }));
    if (!result.success) return notify("error", result.error);
    setDecision(deal.id, false);
    notify("success", `${deal.name} is back in your deck`);
  }

  const deal = queue[0];
  const dealRef = useRef(deal);
  const triageRef = useRef(triage);
  useEffect(() => {
    dealRef.current = deal;
    triageRef.current = triage;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isDeckKeyEvent(event) || !dealRef.current) return;
      event.preventDefault();
      triageRef.current(dealRef.current, event.key === "ArrowRight" ? "flag" : "pass");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function resetPassed() {
    setResetting(true);
    const result = await resetPassedDeals().catch((): ResetPassedResult => ({ success: false, error: "Something went wrong. Please try again." }));
    setResetting(false);
    if (!result.success) return notify("error", result.error);
    setDecided(new Set());
    notify("success", result.restored === 0 ? "You haven't passed on any companies" : `${result.restored} passed ${result.restored === 1 ? "company" : "companies"} restored`);
  }

  const done = total - queue.length;
  const nothingMatched = total === 0 && !hasHistory;

  return (
    <div>
      {loadError && <p role="alert" className="mb-4 rounded-xl border border-rose-400/20 bg-rose-400/5 p-4 text-sm text-rose-200">We couldn&rsquo;t load your deck just now. Please refresh the page.</p>}

      {total > 0 && (
        <div className="mb-3">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            <span aria-live="polite">{queue.length} of {total} remaining</span>
            <span className="hidden sm:inline normal-case tracking-normal text-slate-600">← Pass &nbsp;·&nbsp; Flag →</span>
          </div>
          <div role="progressbar" aria-label="Deck progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-300" style={{ width: `${(done / total) * 100}%` }} />
          </div>
        </div>
      )}

      <AnimatePresence mode="wait" custom={direction} onExitComplete={() => { locked.current = false; }}>
        {deal ? (
          <SwipeCard key={deal.id} deal={deal} direction={direction} onDecide={(kind) => triage(deal, kind)} />
        ) : (
          <motion.section key="caught-up" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-dashed border-white/15 p-10 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300"><Check size={18} aria-hidden /></span>
            <h2 className="mt-4 text-xl font-semibold text-white">{nothingMatched ? "No companies match your mandate yet" : "You’re caught up on your mandate"}</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-400">{nothingMatched ? "No live company fits your current filters. Widen them, or check back when new companies are verified." : "There are no new matching companies right now. Widen your filters to see more, or review what you’ve saved."}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link href="/investor/mandate" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-400 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-300"><SlidersHorizontal size={14} aria-hidden />Widen filters</Link>
              <Link href="/pipeline" className="inline-flex min-h-10 items-center rounded-lg border border-white/15 px-4 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white">Open pipeline</Link>
              <button type="button" onClick={resetPassed} disabled={resetting} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-500 transition-colors hover:text-slate-200 disabled:opacity-50">{resetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} aria-hidden />}Reset Passed Deals</button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
        {toast && (
          <div key={toast.id} role="status" className={`pointer-events-auto flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium shadow-xl shadow-black/40 backdrop-blur ${toast.kind === "success" ? "border-emerald-400/30 bg-slate-900/95 text-emerald-200" : "border-rose-400/30 bg-slate-900/95 text-rose-200"}`}>
            {toast.kind === "success" ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}
            {toast.text}
            {toast.saved && <Link href="/pipeline" className="ml-1 underline decoration-emerald-300/40 underline-offset-2 hover:text-white">View</Link>}
            {toast.undo && <button type="button" onClick={() => undo(toast.undo!)} className="ml-1 font-semibold underline underline-offset-2 hover:text-white">Undo</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function SwipeCard({ deal, direction, onDecide }: { deal: StartupTeaser; direction: SwipeDirection; onDecide: (kind: SwipeDirection) => void }) {
  const x = useMotionValue(0);
  const tilt = useTransform(x, [-220, 0, 220], [-7, 0, 7]);
  const flagHint = useTransform(x, [20, 120], [0, 1]);
  const passHint = useTransform(x, [-120, -20], [1, 0]);

  return (
    <motion.article
      custom={direction}
      variants={cardVariants}
      initial="enter"
      animate="center"
      exit="exit"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.7}
      style={{ x, rotate: tilt }}
      onDragEnd={(_, info) => {
        const decision = swipeDecision(info.offset.x, info.velocity.x);
        if (decision) onDecide(decision);
      }}
      className="relative cursor-grab touch-pan-y select-none overflow-hidden rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl shadow-black/30 active:cursor-grabbing sm:p-8"
    >
      {/* Live drag hints */}
      <motion.span aria-hidden style={{ opacity: flagHint }} className="pointer-events-none absolute right-5 top-5 rounded-md border border-emerald-400/50 px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-emerald-300">Flag</motion.span>
      <motion.span aria-hidden style={{ opacity: passHint }} className="pointer-events-none absolute left-5 top-5 rounded-md border border-white/30 px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-slate-300">Pass</motion.span>
      {/* Emerald "Flagged" flash while the card leaves to the right */}
      <motion.div aria-hidden custom={direction} variants={flashVariants} className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-emerald-400/20">
        <span className="flex items-center gap-2 rounded-full bg-emerald-400 px-5 py-2 text-sm font-bold text-slate-950"><Bookmark size={16} />Flagged</span>
      </motion.div>

      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded-md border border-indigo-400/25 bg-indigo-400/10 px-2 py-0.5 font-medium text-indigo-200">{stageLabel(deal.stage)}</span>
        {deal.location && <span className="text-slate-500">{deal.location}</span>}
      </div>
      <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white">{deal.name}</h2>
      <p className="mt-2 text-base leading-7 text-slate-300">{deal.one_liner}</p>

      <dl className="mt-6 grid gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-2">
        <div className="bg-slate-900 p-4">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Raising</dt>
          <dd className="mt-1 text-sm text-white">{formatFunding(deal.funding_sought)}</dd>
        </div>
        <div className="bg-slate-900 p-4">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Traction</dt>
          <dd className="mt-1 text-sm text-white">{deal.traction_signal || "Not shared yet"}</dd>
        </div>
      </dl>

      {(deal.sectors ?? []).length > 0 && <div className="mt-5 flex flex-wrap gap-2">{(deal.sectors ?? []).map((sector) => <span key={sector} className="rounded-md bg-white/6 px-2.5 py-1 text-xs text-slate-300">{sector}</span>)}</div>}

      <div className="mt-7 grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => onDecide("pass")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/15 px-4 text-sm font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white"><X size={16} aria-hidden />Pass</button>
        <button type="button" onClick={() => onDecide("flag")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300"><Bookmark size={16} aria-hidden />Flag for Later</button>
      </div>
      <Link href={`/deals/${deal.id}`} draggable={false} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/20">
        View Full Company Info<ArrowUpRight size={15} aria-hidden />
      </Link>
    </motion.article>
  );
}
