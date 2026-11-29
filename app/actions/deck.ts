"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { saveDeal } from "@/lib/deals";
import { getInvestorSession } from "@/lib/investor-session";

export type DeckActionResult = { success: true } | { success: false; error: string };

const startupInput = z.object({ startupId: z.uuid() });
const GENERIC_ERROR = "We couldn't record that. Please try again.";
const SIGN_IN_ERROR = "Please sign in with an investor account.";

// DK-10: "Flag for Later" saves the company to the pipeline. Saving never contacts the company (SD-3).
export async function flagDeckDeal(input: unknown): Promise<DeckActionResult> {
  const parsed = startupInput.safeParse(input);
  if (!parsed.success) return { success: false, error: GENERIC_ERROR };
  const session = await getInvestorSession();
  if (!session) return { success: false, error: SIGN_IN_ERROR };

  const saved = await saveDeal(session.supabase, session.user.id, parsed.data.startupId, null);
  if (!saved) return { success: false, error: "That company is no longer available." };
  revalidatePath("/pipeline");
  return { success: true };
}

// "Pass" is logged as a saved deal in the Passed column, which is what keeps it out of the deck
// from then on. An existing row for the company is left untouched.
export async function passDeckDeal(input: unknown): Promise<DeckActionResult> {
  const parsed = startupInput.safeParse(input);
  if (!parsed.success) return { success: false, error: GENERIC_ERROR };
  const session = await getInvestorSession();
  if (!session) return { success: false, error: SIGN_IN_ERROR };

  const { error } = await session.supabase.from("saved_deals").insert({ user_id: session.user.id, startup_id: parsed.data.startupId, pipeline_status: "passed" });
  if (error && error.code !== "23505") {
    console.error("Deck pass error:", error);
    return { success: false, error: GENERIC_ERROR };
  }
  revalidatePath("/pipeline");
  return { success: true };
}

// Reverses a Pass or a Flag made in the deck. A deal that has moved further along the pipeline is
// left alone.
export async function undoDeckDecision(input: unknown): Promise<DeckActionResult> {
  const parsed = startupInput.safeParse(input);
  if (!parsed.success) return { success: false, error: GENERIC_ERROR };
  const session = await getInvestorSession();
  if (!session) return { success: false, error: SIGN_IN_ERROR };

  const { error } = await session.supabase.from("saved_deals").delete().eq("user_id", session.user.id).eq("startup_id", parsed.data.startupId).in("pipeline_status", ["saved", "passed"]);
  if (error) {
    console.error("Deck undo error:", error);
    return { success: false, error: "We couldn't undo that. Please try again." };
  }
  revalidatePath("/deck");
  revalidatePath("/pipeline");
  return { success: true };
}

export type ResetPassedResult = { success: true; restored: number } | { success: false; error: string };

// Brings every passed company back into the deck.
export async function resetPassedDeals(): Promise<ResetPassedResult> {
  const session = await getInvestorSession();
  if (!session) return { success: false, error: SIGN_IN_ERROR };

  const { data, error } = await session.supabase.from("saved_deals").delete().eq("user_id", session.user.id).eq("pipeline_status", "passed").select("id");
  if (error) {
    console.error("Reset passed deals error:", error);
    return { success: false, error: GENERIC_ERROR };
  }
  revalidatePath("/deck");
  revalidatePath("/pipeline");
  return { success: true, restored: data?.length ?? 0 };
}
