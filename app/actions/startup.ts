"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { EVIDENCE_BUCKET, isEvidencePath, type VerificationStatus } from "@/lib/investor-verification";
import { STARTUP_EVIDENCE, formatLocation, getStartupCompleteness, startupProfileSchema, type StartupProfileField } from "@/lib/startups";
import { screenStartup } from "@/lib/screening-server";
import { createClient } from "@/lib/supabase/server";

export type SaveStartupProfileResult =
  | { success: true; status: "draft" | "pending_review" | "rejected" }
  | { success: false; error: string; fieldErrors?: Partial<Record<StartupProfileField, string>> };

const intentSchema = z.enum(["draft", "submit"]);

// PR-1 / PR-2: saves the founder's startup profile (separate from their co-founder profile).
// A draft only needs well-formed values; submitting needs every required field and both
// declarations, and queues the startup for operator review as 'pending_review'.
export async function saveStartupProfile(input: unknown, intent: unknown): Promise<SaveStartupProfileResult> {
  const parsedIntent = intentSchema.safeParse(intent);
  if (!parsedIntent.success) return { success: false, error: "Unknown action." };
  const parsed = startupProfileSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<StartupProfileField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as StartupProfileField;
      fieldErrors[field] ??= issue.message;
    }
    return { success: false, error: "Please fix the highlighted fields.", fieldErrors };
  }
  const values = parsed.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const profile = await getProfile(supabase, user.id);
  if (!profile?.age_confirmed_at) redirect("/onboarding");
  if (profile.role !== "founder") return { success: false, error: "This account is not registered as a founder." };

  const { data: existing } = await supabase.from("startups").select("id, verification_status, submitted_at").eq("owner_user_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle<{ id: string; verification_status: VerificationStatus; submitted_at: string | null }>();
  const current = existing?.verification_status ?? "draft";
  if (current === "verified") return { success: false, error: "Your startup is verified. Contact the GOAT team to change it." };

  // A startup already in review goes back through review on every edit, so it must stay complete.
  const submitting = parsedIntent.data === "submit" || current === "pending_review";
  const now = new Date().toISOString();
  if (submitting) {
    const { fieldErrors } = getStartupCompleteness(values);
    if (!values.safeClaimsDeclared) fieldErrors.safeClaimsDeclared = "Please accept the safe claims declaration.";
    if (!values.activeRaiseConfirmed) fieldErrors.activeRaiseConfirmed = "Please confirm the raise status.";
    // The document was uploaded straight from the browser, so confirm it is in this user's own
    // folder and really exists before attaching it.
    if (!fieldErrors.evidenceFilePath) {
      const { data: exists } = await supabase.storage.from(EVIDENCE_BUCKET).exists(values.evidenceFilePath);
      if (!exists || !isEvidencePath(values.evidenceFilePath, user.id)) fieldErrors.evidenceFilePath = "We couldn't find your uploaded document. Please upload it again.";
    }
    if (Object.keys(fieldErrors).length > 0) return { success: false, error: "Complete every required field before submitting for review.", fieldErrors };
  }
  const status = submitting ? "pending_review" : current;
  const isRegistered = values.companyType === "registered";

  const row = {
    owner_user_id: user.id,
    name: values.name,
    one_liner: values.oneLiner,
    description: values.description || null,
    sectors: values.sectors,
    stage: values.stage,
    location: formatLocation(values.city, values.country) || null,
    funding_sought: Number(values.fundingSought || 0),
    use_of_funds: values.useOfFunds || null,
    traction_signal: values.tractionSignal || null,
    website: values.websiteUrl || null,
    pitch_deck_url: values.pitchDeckUrl || null,
    company_type: values.companyType,
    legal_name: isRegistered ? values.legalName || null : null,
    registration_number: isRegistered ? values.registrationNumber || null : null,
    registration_country: isRegistered ? values.registrationCountry || null : null,
    // Verified investors reach the founder here. Without an address the contact button cannot work,
    // so the sign-in e-mail is used when the field is left empty.
    contact_email: values.contactEmail || user.email || null,
    evidence_type: values.companyType ? STARTUP_EVIDENCE[values.companyType].evidenceType : null,
    evidence_file_path: values.evidenceFilePath || null,
    // Only an operator can verify a startup or set its funding scope; the database enforces that too.
    verification_status: status,
    ...(submitting ? { safe_claims_declared_at: now, active_raise_confirmed_at: now, submitted_at: current === "pending_review" && existing?.submitted_at ? existing.submitted_at : now } : {}),
  };

  const { error } = existing ? await supabase.from("startups").update(row).eq("id", existing.id) : await supabase.from("startups").insert(row);
  if (error) {
    console.error("Startup profile save error:", error);
    return { success: false, error: error.message };
  }

  if (submitting) await screenStartup({ userId: user.id, email: user.email ?? profile.email ?? null, name: values.name, oneLiner: values.oneLiner, description: values.description, useOfFunds: values.useOfFunds, tractionSignal: values.tractionSignal, website: values.websiteUrl, pitchDeckUrl: values.pitchDeckUrl, evidenceFilePath: values.evidenceFilePath });

  revalidatePath("/founder", "layout"); // keeps the progress bar in step with what was just saved
  return { success: true, status };
}
