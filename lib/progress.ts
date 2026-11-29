import { cache } from "react";
import { hasMandateCriteria } from "@/lib/deck";
import type { ProfileStatus } from "@/lib/founder-profile";
import type { VerificationStatus } from "@/lib/investor-verification";
import { MANDATE_COLUMNS, type MandateRow } from "@/lib/mandate";
import { createClient } from "@/lib/supabase/server";

export type StepState = "done" | "current" | "review" | "upcoming";
export type StepperStep = { label: string; detail: string; state: StepState; href: string | null };

// ---------------------------------------------------------------- Founder

/** Where a founder is in the guided flow, derived entirely from what is stored in the database. */
export type FounderPhase = "profile" | "profile_review" | "startup" | "startup_review" | "active";

export type FounderProgress = {
  phase: FounderPhase;
  profileStatus: ProfileStatus | null;
  startupStatus: VerificationStatus | null;
  startupName: string | null;
  /** The page that resumes the founder exactly where they left off. */
  resumePath: string;
};

export const getFounderProgress = cache(async (userId: string): Promise<FounderProgress> => {
  const supabase = await createClient();
  const [{ data: profile }, { data: startup }] = await Promise.all([
    supabase.from("cofounder_profiles").select("visibility_status").eq("user_id", userId).maybeSingle<{ visibility_status: ProfileStatus }>(),
    supabase.from("startups").select("name, verification_status").eq("owner_user_id", userId).order("created_at", { ascending: true }).limit(1).maybeSingle<{ name: string | null; verification_status: VerificationStatus }>(),
  ]);

  const profileStatus = profile?.visibility_status ?? null;
  const startupStatus = startup?.verification_status ?? null;

  let phase: FounderPhase;
  if (profileStatus === null || profileStatus === "draft" || profileStatus === "paused") phase = "profile";
  else if (startupStatus === "verified") phase = "active";
  else if (profileStatus === "pending_review") phase = "profile_review";
  else if (startupStatus === "pending_review") phase = "startup_review";
  else phase = "startup";

  const resumePath = { profile: "/founder/profile", profile_review: "/founder", startup: "/founder/startup", startup_review: "/founder", active: "/cofounders" }[phase];
  return { phase, profileStatus, startupStatus, startupName: startup?.name ?? null, resumePath };
});

export function founderSteps(progress: FounderProgress): StepperStep[] {
  const { phase } = progress;
  return [
    {
      label: "Personal profile",
      detail: phase === "profile" ? "Complete and submit" : phase === "profile_review" ? "In review (48h SLA)" : "Approved",
      state: phase === "profile" ? "current" : phase === "profile_review" ? "review" : "done",
      href: "/founder/profile",
    },
    {
      label: "Startup listing",
      detail: phase === "startup" ? "Register your startup" : phase === "startup_review" ? "In review" : phase === "active" ? "Verified" : progress.startupStatus === "pending_review" ? "Submitted" : "You can start a draft now",
      state: phase === "startup" ? "current" : phase === "startup_review" ? "review" : phase === "active" ? "done" : "upcoming",
      href: "/founder/startup",
    },
    {
      label: "Investor deck & directory",
      detail: phase === "active" ? "Your startup is live" : "Unlocks after approval",
      state: phase === "active" ? "done" : "upcoming",
      href: phase === "active" ? "/cofounders" : null,
    },
  ];
}

// --------------------------------------------------------------- Investor

export type InvestorPhase = "mandate" | "verification" | "verification_review" | "verified";

export type InvestorProgress = { phase: InvestorPhase; verificationStatus: VerificationStatus; hasMandate: boolean; resumePath: string };

export const getInvestorProgress = cache(async (userId: string): Promise<InvestorProgress> => {
  const supabase = await createClient();
  const { data } = await supabase.from("investor_profiles").select(`${MANDATE_COLUMNS}, verification_status`).eq("user_id", userId).maybeSingle<MandateRow & { verification_status: VerificationStatus }>();

  const verificationStatus = data?.verification_status ?? "draft";
  const hasMandate = hasMandateCriteria(data ?? null);

  // A pending investor may browse the preview deck; a verified one gets the full workspace.
  // The Tier 2 data room itself is gated in the database, so this only decides where they land.
  let phase: InvestorPhase;
  if (verificationStatus === "verified") phase = "verified";
  else if (verificationStatus === "pending_review") phase = "verification_review";
  else phase = hasMandate ? "verification" : "mandate";

  const resumePath = { mandate: "/investor/mandate", verification: "/investor/verification", verification_review: "/deck", verified: "/deck" }[phase];
  return { phase, verificationStatus, hasMandate, resumePath };
});

export function investorSteps(progress: InvestorProgress): StepperStep[] {
  const { phase, hasMandate } = progress;
  return [
    { label: "Investment mandate", detail: hasMandate ? "Set" : "Set your criteria", state: hasMandate ? "done" : "current", href: "/investor/mandate" },
    {
      label: "Verification evidence",
      detail: phase === "verified" ? "Verified" : phase === "verification_review" ? "In review" : "Submit your evidence",
      state: phase === "verified" ? "done" : phase === "verification_review" ? "review" : hasMandate ? "current" : "upcoming",
      href: "/investor/verification",
    },
    {
      label: "Verified workspace",
      detail: phase === "verified" ? "Data room unlocked" : "Preview deck until approved",
      state: phase === "verified" ? "done" : "upcoming",
      href: "/deck",
    },
  ];
}
