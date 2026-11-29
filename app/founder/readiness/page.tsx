import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import ReadinessChecklist, { type ReadinessItem } from "@/components/founder/readiness-checklist";
import { signOut } from "@/app/actions/auth";
import { FounderStepper } from "@/components/founder/founder-stepper";
import { destinationForRole, getProfile } from "@/lib/auth";
import { getFounderProgress } from "@/lib/progress";
import { STARTUP_COLUMNS, getStartupCompleteness, rowToStartupProfile, type StartupRow } from "@/lib/startups";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Investor Deck readiness | GOAT" };

const linkClass = "text-slate-400 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-emerald-300";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-slate-900 p-5">
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-6 text-slate-400">{children}</div>
    </section>
  );
}

export default async function FounderReadinessPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const profile = await getProfile(supabase, user.id);
  if (profile?.role !== "founder") redirect(destinationForRole(profile?.role ?? null));

  const [progress, { data: startup }] = await Promise.all([
    getFounderProgress(user.id),
    supabase.from("startups").select(`${STARTUP_COLUMNS}, description, use_of_funds`).eq("owner_user_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle<StartupRow & { description: string | null; use_of_funds: string | null }>(),
  ]);

  // Ticked from what is actually saved, so the list always matches the founder's real position.
  const done: ReadinessItem[] = [];
  if (progress.profileStatus === "pending_review" || progress.profileStatus === "approved") done.push("profile");
  if (startup) {
    const missing = getStartupCompleteness(rowToStartupProfile(startup)).fieldErrors;
    if (!missing.companyType) done.push("company");
    if (!missing.name && !missing.oneLiner && !missing.sectors && !missing.city && !missing.country && !missing.fundingSought) done.push("fields");
    if (!missing.tractionSignal) done.push("traction");
    if (!missing.evidenceFilePath) done.push("evidence");
    if (startup.safe_claims_declared_at && startup.active_raise_confirmed_at) done.push("declarations");
    if (startup.verification_status === "pending_review" || startup.verification_status === "verified") done.push("submitted");
  }

  return (
    <AuthShell wide>
      <div className="mb-8 mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">Readiness</p>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Get ready for the Investor Deck.</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">Everything the GOAT team checks before a startup goes live, in one place. The checklist updates from what you have saved.</p>
        </div>
        <div className="flex shrink-0 items-center gap-4 text-xs">
          <Link href="/founder/profile" className={linkClass}>Founder profile</Link>
          <Link href="/founder/startup" className={linkClass}>Startup profile</Link>
          <form action={signOut}>
            <button type="submit" className={linkClass}>Sign out</button>
          </form>
        </div>
      </div>

      <FounderStepper />

      <div className="mb-5 grid gap-5 md:grid-cols-2">
        <Card title="Student Venture">
          <p>For teams that are not yet incorporated. You are listed as an <strong className="font-medium text-slate-200">Unregistered Student Venture</strong>.</p>
          <p>Evidence: a Student ID, or a University / JA Incubator letter (PDF, PNG or JPG, up to 10 MB).</p>
        </Card>
        <Card title="Registered Company">
          <p>For incorporated companies. You also provide the legal name, registration number and country of registration.</p>
          <p>Evidence: a registry extract, <strong className="font-medium text-slate-200">PDF only</strong>, up to 10 MB.</p>
        </Card>
      </div>

      <div className="mb-5 grid gap-5 md:grid-cols-2">
        <Card title="Required fields">
          <ul className="list-disc space-y-1 pl-5">
            <li>Startup name and a one-liner (10 to 140 characters)</li>
            <li>One to three sectors, stage and location</li>
            <li>Funding target in whole euros</li>
            <li>Traction signal (3 to 60 characters)</li>
            <li>Company type and its evidence document</li>
            <li>Safe claims declaration and active raise confirmation</li>
          </ul>
        </Card>
        <Card title="Safe claims">
          <p>The traction signal is public, so it must be non-financial: for example <em>“12 pilots active”</em>.</p>
          <p>Do not use currency symbols or words such as MRR, ARR, revenue, burn or runway. Revenue figures are shared only with verified investors.</p>
          <p>Never promise returns or make forward-looking financial guarantees. Every claim must be something you can evidence.</p>
        </Card>
      </div>

      <div className="mb-5">
        <Card title="Active raise">
          <p>You confirm the company is actively raising, or will open a round within six months. Use <strong className="font-medium text-slate-200">Confirm Still Active &amp; Raising</strong> on your profile pages regularly. Profiles that are not reconfirmed are paused and leave the deck until you do.</p>
        </Card>
      </div>

      <ReadinessChecklist done={done} />
    </AuthShell>
  );
}
