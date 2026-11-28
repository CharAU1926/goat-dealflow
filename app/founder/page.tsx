import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth/auth-shell";
import { FounderStepper } from "@/components/founder/founder-stepper";
import { StatusBanner } from "@/components/investor/verification-form";
import { destinationForRole, getProfile } from "@/lib/auth";
import { getFounderProgress } from "@/lib/progress";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Founder progress | GOAT" };

// Smart auto-progression: signing in (or reopening the app) lands here, and the database state decides
// where the founder resumes. Drafts are stored server-side, so every form comes back as it was left.
export default async function FounderPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/founder");

  const profile = await getProfile(supabase, user.id);
  if (profile?.role !== "founder") redirect(destinationForRole(profile?.role ?? null));

  const progress = await getFounderProgress(user.id);
  if (progress.phase === "profile") redirect("/founder/profile");
  if (progress.phase === "startup") redirect("/founder/startup");
  if (progress.phase === "active") redirect("/cofounders");

  const profileReview = progress.phase === "profile_review";

  return (
    <AuthShell wide>
      <div className="mb-8 mt-4 flex items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">Founder progress</p>
          <h1 className="text-3xl font-semibold tracking-tight text-white">{profileReview ? "Your profile is under review." : "Your startup is under review."}</h1>
        </div>
        <form action={signOut}>
          <button type="submit" className="text-xs text-slate-500 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-emerald-300">Sign out</button>
        </form>
      </div>

      <FounderStepper />

      {profileReview ? (
        <StatusBanner tone="review" title="Profile Under Review (48h SLA)">
          <p>A GOAT operator is checking your personal profile. We aim to decide within 48 hours, and you&rsquo;ll see a confirmation here the moment it&rsquo;s approved. Your startup listing unlocks next.</p>
        </StatusBanner>
      ) : (
        <StatusBanner tone="review" title="Startup Under Review">
          <p>{progress.startupName ?? "Your startup"} is in the operator review queue. It is not visible to investors until it is approved, and you&rsquo;ll be moved to the co-founder directory automatically.</p>
        </StatusBanner>
      )}

      <div className="mt-6 flex flex-wrap gap-4 text-xs">
        <Link href={profileReview ? "/founder/profile" : "/founder/startup"} className="text-slate-400 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-emerald-300">{profileReview ? "Review or edit your profile" : "Review or edit your startup"}</Link>
        <Link href="/founder/readiness" className="text-slate-500 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-emerald-300">Readiness guide</Link>
      </div>
    </AuthShell>
  );
}
