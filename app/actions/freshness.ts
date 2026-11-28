"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ConfirmActiveResult = { success: true; confirmedAt: string } | { success: false; error: string };

// Profile freshness: one click tells GOAT the founder is still active and still raising. It keeps
// the startup in the investor deck (is_stale = false) and the founder visible to co-founder search.
export async function confirmStillActive(): Promise<ConfirmActiveResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const profile = await getProfile(supabase, user.id);
  if (profile?.role !== "founder") return { success: false, error: "This account is not registered as a founder." };

  const now = new Date().toISOString();
  const [startup, cofounder] = await Promise.all([
    supabase.from("startups").update({ last_confirmed_at: now, active_raise_confirmed_at: now, is_stale: false }).eq("owner_user_id", user.id).select("id"),
    supabase.from("cofounder_profiles").update({ last_confirmed_at: now, is_stale: false }).eq("user_id", user.id).select("user_id"),
  ]);
  const error = startup.error ?? cofounder.error;
  if (error) {
    console.error("Confirm still active error:", error);
    return { success: false, error: "We could not confirm your profile. Please try again." };
  }
  if (!startup.data?.length && !cofounder.data?.length) return { success: false, error: "Save your profile first, then confirm it here." };

  revalidatePath("/founder/startup");
  revalidatePath("/founder/profile");
  return { success: true, confirmedAt: now };
}
