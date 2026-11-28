"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CLOSED_BETA_MESSAGE } from "@/lib/waitlist";
import { CONSENT_VERSION, canAccessBeta, USER_ROLES, consumeAuthIntent, destinationForRole, getOrigin, getProfile, resolvePostLoginPath, safeNextPath, setAuthIntent } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";

export type AuthActionResult = { success: true } | { success: false; error: string; retryAfter?: number };

const AGE_GATE_ERROR = "Please confirm that you are at least 18 and accept the Terms of Service and Privacy Notice.";
const TEN_MINUTES = 10 * 60 * 1000;

// AU-8: the age gate is enforced here as well as in the UI, so it cannot be bypassed.
const consentSchema = z.object({
  ageConfirmed: z.literal(true, AGE_GATE_ERROR),
  marketingOptIn: z.boolean(),
  next: z.string().nullable(),
  flag: z.object({ startupId: z.uuid(), campaign: z.string().nullable() }).nullish(),
});

const magicLinkSchema = consentSchema.extend({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
});

export async function requestMagicLink(input: unknown): Promise<AuthActionResult> {
  const parsed = magicLinkSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const { email, marketingOptIn, next, flag } = parsed.data;

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const limits = [rateLimit(`magic:email:${email}`, 3, TEN_MINUTES), rateLimit(`magic:ip:${ip}`, 10, TEN_MINUTES)];
  const blocked = limits.find((limit) => !limit.allowed);
  if (blocked) {
    return { success: false, error: "Too many sign-in links requested. Please wait a few minutes and try again.", retryAfter: blocked.retryAfter };
  }

  const supabase = await createClient();
  if (!(await canAccessBeta(supabase, email))) return { success: false, error: CLOSED_BETA_MESSAGE };

  await setAuthIntent({ marketingOptIn, next: safeNextPath(next), flag });

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${await getOrigin()}/auth/callback` },
  });

  if (error) {
    if (error.status === 429) {
      return { success: false, error: "A sign-in link was sent recently. Please wait a minute before requesting another.", retryAfter: 60 };
    }
    console.error("Magic link error:", error);
    return { success: false, error: "We couldn't send your sign-in link. Please try again." };
  }

  return { success: true };
}

const passwordSignInSchema = consentSchema.extend({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password.").max(200),
});

// Instant sign-in for returning users. Failures are deliberately generic so the form cannot be used to
// discover which emails have accounts or passwords.
export async function signInWithPassword(input: unknown): Promise<AuthActionResult> {
  const parsed = passwordSignInSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const { email, password, marketingOptIn, next, flag } = parsed.data;

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const limits = [rateLimit(`password:email:${email}`, 8, TEN_MINUTES), rateLimit(`password:ip:${ip}`, 30, TEN_MINUTES)];
  const blocked = limits.find((limit) => !limit.allowed);
  if (blocked) return { success: false, error: "Too many sign-in attempts. Please wait a few minutes and try again.", retryAfter: blocked.retryAfter };

  const supabase = await createClient();
  if (!(await canAccessBeta(supabase, email))) return { success: false, error: CLOSED_BETA_MESSAGE };

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (error && error.status !== 400) console.error("Password sign-in error:", error);
    return { success: false, error: "Incorrect email or password. If you haven't set a password yet, use an email link instead." };
  }

  // Consent given on this screen is recorded exactly as it is for magic-link and Google sign-in.
  const intent = { ageConfirmedAt: new Date().toISOString(), marketingOptIn, next: safeNextPath(next), flag };
  redirect(await resolvePostLoginPath(supabase, data.user, intent));
}

const createPasswordSchema = consentSchema.extend({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(10, "Use at least 10 characters.").max(72, "Use at most 72 characters."),
  confirm: z.string(),
}).refine((value) => value.password === value.confirm, { message: "The two passwords don't match.", path: ["confirm"] });

// First-time access for invited users: creates the account with a password and signs in immediately,
// with no magic-link round trip. Only emails that pass the closed-beta gate and have NO existing account
// can use it, so it can never be used to overwrite someone else's password.
export async function createPasswordAccount(input: unknown): Promise<AuthActionResult> {
  const parsed = createPasswordSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const { email, password, marketingOptIn, next, flag } = parsed.data;

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const limits = [rateLimit(`create-password:email:${email}`, 5, TEN_MINUTES), rateLimit(`create-password:ip:${ip}`, 10, TEN_MINUTES)];
  const blocked = limits.find((limit) => !limit.allowed);
  if (blocked) return { success: false, error: "Too many attempts. Please wait a few minutes and try again.", retryAfter: blocked.retryAfter };

  const supabase = await createClient();
  if (!(await canAccessBeta(supabase, email))) return { success: false, error: CLOSED_BETA_MESSAGE };

  const admin = getAdminClient();
  if (!admin) {
    console.error("createPasswordAccount: SUPABASE_SERVICE_ROLE_KEY is not configured.");
    return { success: false, error: "Password setup is unavailable right now. Please use an email link instead." };
  }

  const { error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (createError) {
    const exists = createError.code === "email_exists" || /already (been )?registered|already exists/i.test(createError.message);
    if (exists) return { success: false, error: "An account already exists for this email. Sign in with your password, or use an email link and set a new password after signing in." };
    console.error("Create password account error:", createError);
    return { success: false, error: "We couldn't create your account. Please try again." };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    console.error("Sign-in after password creation failed:", error);
    return { success: false, error: "Your password was saved, but we couldn't sign you in. Please sign in with it now." };
  }

  // Seed the profile with the role they chose on the waitlist so they skip role selection and land in the right flow.
  const now = new Date().toISOString();
  const { data: entry } = await admin.from("waitlist").select("role").ilike("email", email).maybeSingle<{ role: string | null }>();
  const role = entry?.role === "founder" || entry?.role === "investor" ? entry.role : null;
  if (role) {
    const { error: profileError } = await admin.from("profiles").upsert({ id: data.user.id, email, role, age_confirmed_at: now, consent_version: CONSENT_VERSION, updated_at: now }, { onConflict: "id" });
    if (profileError) console.error("Profile seed failed:", profileError);
  }

  const path = await resolvePostLoginPath(supabase, data.user, { ageConfirmedAt: now, marketingOptIn, next: safeNextPath(next), flag });
  // Best effort: the column only exists once the notifications_and_passwords migration is applied.
  const { error: markerError } = await admin.from("profiles").update({ has_password: true }).eq("id", data.user.id);
  if (markerError) console.error("Password marker update failed:", markerError);
  redirect(path);
}

const setPasswordSchema = z
  .object({ password: z.string().min(10, "Use at least 10 characters.").max(72, "Use at most 72 characters."), confirm: z.string() })
  .refine((value) => value.password === value.confirm, { message: "The two passwords don't match.", path: ["confirm"] });

// Lets a signed-in user (e.g. one who arrived by magic link) set a password for instant sign-in next time.
export async function setPassword(input: unknown): Promise<AuthActionResult> {
  const parsed = setPasswordSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Your session has expired. Please sign in again." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    console.error("Set password error:", error);
    return { success: false, error: error.message };
  }

  const { error: markerError } = await supabase.from("profiles").update({ has_password: true }).eq("id", user.id);
  if (markerError) console.error("Password marker update failed:", markerError);
  return { success: true };
}

export async function signInWithGoogle(input: unknown): Promise<AuthActionResult> {
  const parsed = consentSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  await setAuthIntent({ marketingOptIn: parsed.data.marketingOptIn, next: safeNextPath(parsed.data.next), flag: parsed.data.flag });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await getOrigin()}/auth/callback` },
  });

  if (error || !data.url) {
    console.error("Google sign-in error:", error);
    return { success: false, error: "Google sign-in is unavailable right now. Please use an email link instead." };
  }

  redirect(data.url);
}

const selectRoleSchema = z.object({ role: z.enum(USER_ROLES), ageConfirmed: z.boolean(), next: z.string().nullish() });

// AU-4: first-time role selection. The age gate shows here only when no confirmation was
// recorded at sign-in (e.g. a magic link opened on a different device), and an earlier
// confirmation timestamp is kept rather than overwritten.
export async function selectRole(input: unknown): Promise<AuthActionResult> {
  const parsed = selectRoleSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Choose how you will use GOAT to continue." };
  const { role, ageConfirmed } = parsed.data;
  // An investor who flagged a deal before signing up continues to that deal after choosing a role.
  const next = role === "investor" ? safeNextPath(parsed.data.next) : null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const profile = await getProfile(supabase, user.id);
  if (profile?.role) redirect(destinationForRole(profile.role));
  if (!profile?.age_confirmed_at && !ageConfirmed) return { success: false, error: AGE_GATE_ERROR };

  const now = new Date().toISOString();
  const { error } = await supabase.from("profiles").upsert({
    id: user.id,
    email: user.email,
    role,
    age_confirmed_at: profile?.age_confirmed_at ?? now,
    consent_version: CONSENT_VERSION,
    updated_at: now,
  });
  if (error) {
    console.error("Role selection error:", error);
    return { success: false, error: error.message };
  }

  redirect(next ?? destinationForRole(role));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  await consumeAuthIntent();
  redirect("/login");
}
