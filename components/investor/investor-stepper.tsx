import { NotificationsBanner } from "@/components/notifications-banner";
import { ProgressStepper } from "@/components/progress-stepper";
import { getInvestorProgress, investorSteps } from "@/lib/progress";
import { createClient } from "@/lib/supabase/server";

/** Approval banner plus the persistent 3-step progress bar shown across investor routes. */
export async function InvestorStepper() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle<{ role: string | null }>();
  if (profile?.role !== "investor") return null;

  const progress = await getInvestorProgress(user.id);
  return (
    <>
      <NotificationsBanner />
      <ProgressStepper steps={investorSteps(progress)} label="Investor progress" />
      {progress.phase === "verification_review" && (
        <p className="mb-6 rounded-xl border border-amber-300/25 bg-amber-300/5 px-4 py-3 text-xs leading-5 text-amber-100">
          Preview mode: you can browse the deck while your verification is reviewed. Confidential decks, metrics and founder contact unlock automatically once an operator approves you.
        </p>
      )}
    </>
  );
}
