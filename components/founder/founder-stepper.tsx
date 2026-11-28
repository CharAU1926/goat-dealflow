import { BadgeCheck } from "lucide-react";
import { NotificationsBanner } from "@/components/notifications-banner";
import { ProgressStepper } from "@/components/progress-stepper";
import { founderSteps, getFounderProgress } from "@/lib/progress";
import { createClient } from "@/lib/supabase/server";

/** Approval banner plus the persistent 3-step progress bar shown across founder routes. */
export async function FounderStepper() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle<{ role: string | null }>();
  if (profile?.role !== "founder") return null;

  const progress = await getFounderProgress(user.id);
  return (
    <>
      <NotificationsBanner />
      {progress.phase === "active" && (
        <div className="mb-3 flex flex-wrap gap-2" aria-label="Founder status badges">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold text-emerald-200"><BadgeCheck size={13} aria-hidden="true" />Approved founder</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold text-emerald-200"><BadgeCheck size={13} aria-hidden="true" />Verified startup{progress.startupName ? ` · ${progress.startupName}` : ""}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-400/10 px-3 py-1 text-[11px] font-semibold text-indigo-200"><BadgeCheck size={13} aria-hidden="true" />Live on investor deck</span>
        </div>
      )}
      <ProgressStepper steps={founderSteps(progress)} label="Founder progress" />
    </>
  );
}
