"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { generateReferralId } from "@/lib/referrals";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

async function requireOperator() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const profile = await getProfile(supabase, user.id);
  return profile?.role === "operator" ? { supabase, userId: user.id } : null;
}

// REF-1: operators mint a partner link. The id is opaque; the partner name only lives in the database.
export async function createReferral(input: unknown): Promise<Result<{ id: string }>> {
  const parsed = z.object({ sourceLabel: z.string().trim().min(1, "Choose or enter a partner name.").max(60, "Keep the name under 60 characters.") }).safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const operator = await requireOperator();
  if (!operator) return { success: false, error: "Operator access is required." };

  for (let attempt = 0; attempt < 3; attempt++) {
    const id = generateReferralId();
    const { error } = await operator.supabase.from("referrals").insert({ id, creator_user_id: operator.userId, source_label: parsed.data.sourceLabel });
    if (!error) {
      revalidatePath("/operator/review");
      return { success: true, id };
    }
    if (error.code !== "23505") {
      console.error("Create referral error:", error);
      return { success: false, error: error.message };
    }
  }
  return { success: false, error: "Could not generate a unique link. Please try again." };
}

// Marks profiles nobody has reconfirmed recently as stale, which removes them from the deal deck.
export async function markStaleProfiles(input: unknown): Promise<Result<{ startups: number; cofounders: number }>> {
  const parsed = z.object({ days: z.number().int().min(7).max(365) }).safeParse(input);
  if (!parsed.success) return { success: false, error: "Enter a number of days between 7 and 365." };
  const operator = await requireOperator();
  if (!operator) return { success: false, error: "Operator access is required." };

  const { data, error } = await operator.supabase.rpc("mark_stale_profiles", { p_days: parsed.data.days }).single<{ startups_marked: number; cofounders_marked: number }>();
  if (error) {
    console.error("Mark stale error:", error);
    return { success: false, error: error.message };
  }
  revalidatePath("/operator/review");
  return { success: true, startups: data.startups_marked, cofounders: data.cofounders_marked };
}
