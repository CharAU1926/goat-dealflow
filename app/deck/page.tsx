import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth/auth-shell";
import DeckTriage from "@/components/investor/deck-triage";
import { OperatorBadge } from "@/components/operator/operator-nav";
import { InvestorStepper } from "@/components/investor/investor-stepper";
import { InvestorNav } from "@/components/investor/investor-nav";
import { DECK_LIMIT, deckCriteria, hasMandateCriteria } from "@/lib/deck";
import { requireInvestorPage } from "@/lib/investor-session";
import { MANDATE_COLUMNS, type MandateRow } from "@/lib/mandate";
import { TEASER_COLUMNS, type StartupTeaser } from "@/lib/startups";

export const metadata: Metadata = { title: "Deal deck | GOAT" };

// MT-1: every mandate criterion is applied in the database query, not in the browser.
export default async function DealDeckPage() {
  const { supabase, user, profile } = await requireInvestorPage("/deck", { allowOperator: true });

  const { data: mandate } = await supabase.from("investor_profiles").select(MANDATE_COLUMNS).eq("user_id", user.id).maybeSingle<MandateRow>();
  const criteria = deckCriteria(mandate);

  // Anything already in the pipeline (saved, or passed) is never shown again.
  const { data: seen } = await supabase.from("saved_deals").select("startup_id").eq("user_id", user.id);
  const seenIds = (seen ?? []).map((row: { startup_id: string }) => row.startup_id);

  let query = supabase.from("startup_teasers").select(TEASER_COLUMNS).in("funding_scope", criteria.scopes);
  if (criteria.sectorTags.length > 0) query = query.overlaps("sectors", criteria.sectorTags);
  if (criteria.stages.length > 0) query = query.in("stage", criteria.stages);
  if (criteria.location) query = query.or(criteria.location);
  // Advisory cheque: a round is usually larger than one ticket, so only a minimum is enforced and
  // the maximum is never used to hide companies.
  if (criteria.chequeMin !== null) query = query.gte("funding_sought", criteria.chequeMin);
  if (seenIds.length > 0) query = query.not("id", "in", `(${seenIds.join(",")})`);

  const { data, error } = await query
    .order("readiness_score", { ascending: false })
    .order("verified_at", { ascending: false })
    .limit(DECK_LIMIT)
    .overrideTypes<StartupTeaser[]>();
  if (error) console.error("Deal deck query error:", error);
  const deals = data ?? [];

  return (
    <AuthShell wide>
      <div className="mb-2 mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">Daily deal deck</p>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Companies that match your mandate</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
            Flag what you want to look at later, or pass. Flagged deals go to your pipeline.
            {!hasMandateCriteria(mandate) && <> You haven&rsquo;t set a mandate yet, so you&rsquo;re seeing every live company. <Link href="/investor/mandate" className="text-emerald-300 underline decoration-emerald-300/30 underline-offset-4">Set your mandate</Link>.</>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          {profile.role === "operator" && <OperatorBadge />}
          <form action={signOut}>
          <button type="submit" className="text-xs text-slate-500 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-emerald-300">Sign out</button>
        </form>
        </div>
      </div>
      <InvestorStepper />
      <InvestorNav current="/deck" />
      <DeckTriage initialDeals={deals} loadError={Boolean(error)} hasHistory={seenIds.length > 0} />
    </AuthShell>
  );
}
