"use server";

import { createHmac } from "node:crypto";
import { createClient as createAdminClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { CONSENT_VERSION, getProfile } from "@/lib/auth";
import { DEV_PERSONAS, type DevPersona } from "@/lib/dev-dock";

// Developer-only tooling: role switching without magic links, and test data seeding.
//
// Safety:
//  * Everything refuses to run in a production build unless BOTH NEXT_PUBLIC_SHOW_DEV_DOCK=true and the
//    server-only ALLOW_DEV_AUTH=true are set, because these actions can mint an operator session.
//  * Mock accounts use @example.com addresses and passwords derived (HMAC) from the service-role key,
//    so nobody without that key can sign in as them even though they live in the real auth schema.

export type DevActionResult = { success: true; message: string; redirectTo?: string } | { success: false; error: string };
export type DevWhoAmI = { email: string; role: string | null } | null;

// Where each mock role lands after a one-click login.
const PERSONA_HOME: Record<DevPersona, string> = {
  founder: "/cofounders",
  verified_investor: "/pipeline",
  unverified_investor: "/investor/verification",
  operator: "/operator/review",
};

const MOCK_DOMAIN = "example.com";

function devAccessError() {
  if (process.env.NODE_ENV !== "production") return null;
  if (process.env.NEXT_PUBLIC_SHOW_DEV_DOCK === "true" && process.env.ALLOW_DEV_AUTH === "true") return null;
  return "Dev tools are disabled in production builds. Set ALLOW_DEV_AUTH=true on the server to enable them.";
}

function getAdmin(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) return null;
  return createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const passwordFor = (email: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(`khora-dev:${email}`).digest("hex");

async function ensureUser(admin: SupabaseClient, email: string, fullName: string, resetPassword: boolean): Promise<string> {
  const password = passwordFor(email);
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName, dev_mock: true } });
  if (created.data.user) return created.data.user.id;

  // Already exists: find its id (profiles first, then the auth user list).
  const { data: profile } = await admin.from("profiles").select("id").eq("email", email).maybeSingle<{ id: string }>();
  let id = profile?.id;
  if (!id) {
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    id = list?.users.find((user) => user.email?.toLowerCase() === email)?.id;
  }
  if (!id) throw new Error(created.error?.message ?? `Could not create ${email}.`);
  if (resetPassword) {
    const { error } = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
    if (error) throw new Error(error.message);
  }
  return id;
}

// WL-3: the closed-beta gate only lets invited emails (or existing accounts) in, so mock users are invited.
async function ensureInvited(admin: SupabaseClient, email: string, role: "founder" | "investor") {
  const { error } = await admin.from("waitlist").upsert({ email, role, status: "invited", invited_at: new Date().toISOString(), source: "dev_dock", campaign: "dev" }, { onConflict: "email" });
  if (error) throw new Error(`waitlist: ${error.message}`);
  const { data, error: gateError } = await admin.rpc("can_access_beta", { p_email: email });
  if (gateError) throw new Error(`beta gate check: ${gateError.message}`);
  if (data !== true) throw new Error(`${email} still fails the beta gate.`);
}

async function upsertProfile(admin: SupabaseClient, id: string, email: string, fullName: string, role: "founder" | "investor" | "operator") {
  const { error } = await admin.from("profiles").upsert({ id, email, full_name: fullName, role, age_confirmed_at: new Date().toISOString(), consent_version: CONSENT_VERSION }, { onConflict: "id" });
  if (error) throw new Error(`profiles: ${error.message}`);
}

type FounderSeed = { name: string; city: string; headline: string; skills: string[]; roles: string[]; commitment: "full_time" | "part_time"; companyType: "student" | "registered"; equity: [number, number]; languages: string[] };

function founderRow(userId: string, seed: FounderSeed) {
  const now = new Date().toISOString();
  return {
    user_id: userId,
    name: seed.name,
    headline: seed.headline,
    bio: `${seed.headline}. Based in ${seed.city}, I am looking for a co-founder to build a venture-backed company out of the Eastern Mediterranean, starting with a focused pilot.`,
    location: seed.city,
    languages: seed.languages,
    skills: seed.skills,
    roles_sought: seed.roles,
    commitment: seed.commitment,
    equity_min: seed.equity[0],
    equity_max: seed.equity[1],
    linkedin_url: `https://www.linkedin.com/in/${seed.name.toLowerCase().replace(/[^a-z]+/g, "-")}`,
    company_type: seed.companyType,
    visibility_status: "approved",
    submitted_at: now,
  };
}

const DEV_FOUNDER_SEED: FounderSeed = { name: "Dev Founder", city: "Nicosia", headline: "Full-stack engineer building maritime software", skills: ["Frontend", "Backend", "Product Management"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "registered", equity: [20, 40], languages: ["English", "Greek"] };

const PERSONA_EMAIL: Record<DevPersona, string> = {
  founder: `dev-founder@${MOCK_DOMAIN}`,
  verified_investor: `dev-verified-investor@${MOCK_DOMAIN}`,
  unverified_investor: `dev-unverified-investor@${MOCK_DOMAIN}`,
  operator: `dev-operator@${MOCK_DOMAIN}`,
};
const PERSONA_NAME: Record<DevPersona, string> = {
  founder: "Dev Founder",
  verified_investor: "Dev Verified Investor",
  unverified_investor: "Dev Unverified Investor",
  operator: "Dev Operator",
};

async function prepareAccount(admin: SupabaseClient, persona: DevPersona) {
  const email = PERSONA_EMAIL[persona];
  const name = PERSONA_NAME[persona];
  const id = await ensureUser(admin, email, name, true);
  const now = new Date().toISOString();
  await ensureInvited(admin, email, persona === "founder" || persona === "operator" ? "founder" : "investor");

  if (persona === "founder") {
    await upsertProfile(admin, id, email, name, "founder");
    const { error } = await admin.from("cofounder_profiles").upsert(founderRow(id, DEV_FOUNDER_SEED), { onConflict: "user_id" });
    if (error) throw new Error(`cofounder_profiles: ${error.message}`);
  } else if (persona === "operator") {
    await upsertProfile(admin, id, email, name, "operator");
  } else {
    await upsertProfile(admin, id, email, name, "investor");
    const verified = persona === "verified_investor";
    const { error } = await admin.from("investor_profiles").upsert(
      {
        user_id: id,
        investor_type: "angel",
        firm: "Dev Angels Network",
        title: "Angel investor",
        funds_student_companies: true,
        verification_status: verified ? "verified" : "draft",
        submitted_at: verified ? now : null,
        verified_at: verified ? now : null,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(`investor_profiles: ${error.message}`);
  }
  return email;
}

export async function devLoginAs(persona: DevPersona): Promise<DevActionResult> {
  const blocked = devAccessError();
  if (blocked) return { success: false, error: blocked };
  if (!DEV_PERSONAS.includes(persona)) return { success: false, error: "Unknown role." };

  const admin = getAdmin();
  if (!admin) return { success: false, error: "SUPABASE_SERVICE_ROLE_KEY (or the Supabase URL) is not configured." };

  try {
    const email = await prepareAccount(admin, persona);
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: passwordFor(email) });
    if (error || !data.session) return { success: false, error: `Sign-in failed: ${error?.message ?? "no session returned"}` };
    return { success: true, message: `Signed in as ${email}`, redirectTo: PERSONA_HOME[persona] };
  } catch (error) {
    console.error("Dev login failed:", error);
    return { success: false, error: error instanceof Error ? error.message : "Dev login failed." };
  }
}

export async function devSignOut(): Promise<DevActionResult> {
  const blocked = devAccessError();
  if (blocked) return { success: false, error: blocked };
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) return { success: false, error: error.message };
  return { success: true, message: "Signed out", redirectTo: "/" };
}

/** Who the browser is currently signed in as, for the dock header. */
export async function devWhoAmI(): Promise<DevWhoAmI> {
  if (devAccessError()) return null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const profile = await getProfile(supabase, user.id);
  return { email: user.email ?? "unknown", role: profile?.role ?? null };
}

// 20 approved Greek / Cypriot founder profiles, so the CF-13 opening threshold is met immediately.
const FOUNDERS: FounderSeed[] = [
  { name: "Andreas Charalambous", city: "Nicosia", headline: "Backend engineer with a fintech payments background", skills: ["Backend", "Security", "DevOps / Cloud"], roles: ["CTO"], commitment: "full_time", companyType: "registered", equity: [15, 35], languages: ["English", "Greek"] },
  { name: "Eleni Papadopoulou", city: "Athens", headline: "Product manager shipping B2B SaaS for logistics", skills: ["Product Management", "User Research", "Product Analytics"], roles: ["CEO"], commitment: "full_time", companyType: "registered", equity: [20, 40], languages: ["English", "Greek", "French"] },
  { name: "Nikos Georgiou", city: "Limassol", headline: "Maritime operations lead turned startup founder", skills: ["Business Operations", "Supply Chain", "Sales"], roles: ["CTO", "Lead Dev"], commitment: "part_time", companyType: "student", equity: [10, 30], languages: ["English", "Greek"] },
  { name: "Maria Constantinou", city: "Larnaca", headline: "UX designer focused on health and wellbeing apps", skills: ["UX / UI Design", "User Research", "Frontend"], roles: ["CEO", "CTO"], commitment: "full_time", companyType: "student", equity: [15, 30], languages: ["English", "Greek"] },
  { name: "Dimitris Alexiou", city: "Thessaloniki", headline: "Machine learning engineer with two published papers", skills: ["AI / ML", "Data Engineering", "Backend"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "registered", equity: [20, 45], languages: ["English", "Greek", "German"] },
  { name: "Sofia Ioannou", city: "Paphos", headline: "Tourism-tech growth marketer with agency experience", skills: ["Marketing", "Community", "Partnerships"], roles: ["CTO", "Lead Dev"], commitment: "part_time", companyType: "student", equity: [10, 25], languages: ["English", "Greek", "Russian"] },
  { name: "Christos Michaelides", city: "Nicosia", headline: "Hardware and IoT engineer building smart-port sensors", skills: ["Hardware / IoT", "Backend", "Security"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "registered", equity: [20, 40], languages: ["English", "Greek"] },
  { name: "Katerina Vasileiou", city: "Athens", headline: "Finance lead who has raised two seed rounds", skills: ["Finance", "Fundraising", "Legal / Compliance"], roles: ["CTO", "Lead Dev"], commitment: "full_time", companyType: "registered", equity: [15, 35], languages: ["English", "Greek"] },
  { name: "Yiannis Stylianou", city: "Limassol", headline: "Mobile developer with consumer apps at scale", skills: ["Mobile", "Frontend", "Product Analytics"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "student", equity: [15, 35], languages: ["English", "Greek"] },
  { name: "Anna Karagianni", city: "Patras", headline: "Climate scientist moving into energy-tech ventures", skills: ["Data Engineering", "Business Operations", "Partnerships"], roles: ["CTO", "Lead Dev"], commitment: "part_time", companyType: "student", equity: [10, 30], languages: ["English", "Greek", "Italian"] },
  { name: "Petros Antoniou", city: "Larnaca", headline: "DevOps engineer who scaled infrastructure for a travel platform", skills: ["DevOps / Cloud", "Backend", "Security"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "registered", equity: [20, 40], languages: ["English", "Greek"] },
  { name: "Irini Theodorou", city: "Nicosia", headline: "Legal and compliance specialist for regulated fintech", skills: ["Legal / Compliance", "Finance", "Partnerships"], roles: ["CTO", "Lead Dev"], commitment: "part_time", companyType: "registered", equity: [10, 25], languages: ["English", "Greek", "Arabic"] },
  { name: "Stelios Papadakis", city: "Heraklion", headline: "Full-stack developer and hackathon winner", skills: ["Frontend", "Backend", "Mobile"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "student", equity: [20, 45], languages: ["English", "Greek"] },
  { name: "Despina Kyriakou", city: "Limassol", headline: "B2B sales leader across the Eastern Mediterranean", skills: ["Sales", "Partnerships", "Marketing"], roles: ["CTO", "Lead Dev"], commitment: "full_time", companyType: "registered", equity: [15, 35], languages: ["English", "Greek", "Russian"] },
  { name: "Giorgos Mavrides", city: "Athens", headline: "Data engineer with a background in shipping analytics", skills: ["Data Engineering", "AI / ML", "DevOps / Cloud"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "registered", equity: [20, 40], languages: ["English", "Greek"] },
  { name: "Marilena Christou", city: "Paphos", headline: "Community builder running a university founders club", skills: ["Community", "Marketing", "People / Hiring"], roles: ["CTO", "Lead Dev"], commitment: "part_time", companyType: "student", equity: [10, 25], languages: ["English", "Greek"] },
  { name: "Panagiotis Nikolaou", city: "Thessaloniki", headline: "Robotics engineer prototyping warehouse automation", skills: ["Hardware / IoT", "AI / ML", "Backend"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "student", equity: [20, 40], languages: ["English", "Greek", "German"] },
  { name: "Elpida Demetriou", city: "Larnaca", headline: "Product designer and former agency creative director", skills: ["UX / UI Design", "Product Management", "Frontend"], roles: ["CTO", "Lead Dev"], commitment: "full_time", companyType: "registered", equity: [15, 30], languages: ["English", "Greek", "French"] },
  { name: "Kostas Frangou", city: "Nicosia", headline: "Cybersecurity consultant building a compliance product", skills: ["Security", "Backend", "Legal / Compliance"], roles: ["CEO", "Growth Lead"], commitment: "full_time", companyType: "registered", equity: [20, 40], languages: ["English", "Greek"] },
  { name: "Thalia Makridou", city: "Athens", headline: "Healthtech operator with hospital pilot experience", skills: ["Business Operations", "Product Management", "Partnerships"], roles: ["CTO", "Lead Dev"], commitment: "full_time", companyType: "student", equity: [15, 35], languages: ["English", "Greek", "Spanish"] },
];

const SAMPLE_DECK_URL = "https://khoraflow.com/sample-deck.pdf";

// Six live companies: Cyprus and Greece, Pre-Seed and Seed, across AI, FinTech, Health and SaaS.
// The last one is a student venture that is only open to investors who fund student companies.
const STARTUPS = [
  { name: "Poseidon Fleet Analytics", email: "team@poseidonfleet.io", metrics: [{ label: "MRR", value: "€22k" }, { label: "MoM growth", value: "14%" }, { label: "Runway", value: "16 months" }] as readonly { label: string; value: string }[], oneLiner: "Predictive maintenance for Mediterranean merchant fleets.", sectors: ["AI / ML", "Maritime"], stage: "seed", location: "Limassol, Cyprus", funding: 750000, traction: "4 shipping pilots live", score: 88, company: "registered", scope: "all_investors" },
  { name: "Halcyon Health", email: "founders@halcyonhealth.eu", metrics: [{ label: "MRR", value: "€14k" }, { label: "MoM growth", value: "18%" }, { label: "Runway", value: "14 months" }] as readonly { label: string; value: string }[], oneLiner: "Remote patient follow-up for island and rural clinics.", sectors: ["Healthtech"], stage: "pre_seed", location: "Athens, Greece", funding: 400000, traction: "3 clinics onboarded", score: 84, company: "registered", scope: "all_investors" },
  { name: "Drachma Pay", email: "hello@drachmapay.com", metrics: [{ label: "MRR", value: "€31k" }, { label: "MoM growth", value: "11%" }, { label: "Runway", value: "20 months" }] as readonly { label: string; value: string }[], oneLiner: "Instant cross-border payouts for freelancers in the Eastern Mediterranean.", sectors: ["Fintech"], stage: "seed", location: "Nicosia, Cyprus", funding: 900000, traction: "2,000 active wallets", score: 82, company: "registered", scope: "all_investors" },
  { name: "Agora Stack", email: "team@agorastack.gr", metrics: [{ label: "MRR", value: "€9k" }, { label: "MoM growth", value: "16%" }, { label: "Runway", value: "12 months" }] as readonly { label: string; value: string }[], oneLiner: "Back-office SaaS for independent retailers across Greece.", sectors: ["SaaS"], stage: "pre_seed", location: "Thessaloniki, Greece", funding: 350000, traction: "60 paying shops", score: 79, company: "registered", scope: "all_investors" },
  { name: "Cypria Insight", email: "founders@cypriainsight.com", metrics: [{ label: "MRR", value: "€12k" }, { label: "MoM growth", value: "13%" }, { label: "Runway", value: "15 months" }] as readonly { label: string; value: string }[], oneLiner: "AI copilots that turn hotel feedback into weekly action plans.", sectors: ["AI / ML", "SaaS"], stage: "seed", location: "Larnaca, Cyprus", funding: 600000, traction: "12 hotels piloting", score: 77, company: "registered", scope: "all_investors" },
  { name: "Campus Care", email: "team@campuscare.gr", metrics: [{ label: "Pilot revenue", value: "€2.5k" }, { label: "Active students", value: "1,800" }, { label: "Runway", value: "9 months" }] as readonly { label: string; value: string }[], oneLiner: "Student-built mental-health check-ins for Greek universities.", sectors: ["Healthtech"], stage: "pre_seed", location: "Patras, Greece", funding: 120000, traction: "3 universities piloting", score: 70, company: "student", scope: "student_funds_only" },
] as const;

export async function devSeedTestData(): Promise<DevActionResult> {
  const blocked = devAccessError();
  if (blocked) return { success: false, error: blocked };
  const admin = getAdmin();
  if (!admin) return { success: false, error: "SUPABASE_SERVICE_ROLE_KEY (or the Supabase URL) is not configured." };

  try {
    const ids: string[] = [];
    // Sequential on purpose: the Auth admin API rate-limits bursts.
    for (const [index, seed] of FOUNDERS.entries()) {
      const email = `seed-founder-${String(index + 1).padStart(2, "0")}@${MOCK_DOMAIN}`;
      const id = await ensureUser(admin, email, seed.name, false);
      await upsertProfile(admin, id, email, seed.name, "founder");
      const { error } = await admin.from("cofounder_profiles").upsert(founderRow(id, seed), { onConflict: "user_id" });
      if (error) throw new Error(`cofounder_profiles (${seed.name}): ${error.message}`);
      ids.push(id);
    }

    // Create or refresh each company so re-running always leaves all six live and verified.
    for (const [index, startup] of STARTUPS.entries()) {
      const ownerId = ids[index];
      const now = new Date().toISOString();
      const row = {
        owner_user_id: ownerId,
        name: startup.name,
        one_liner: startup.oneLiner,
        description: `${startup.oneLiner} Built by a small Greek-Cypriot team with live pilot customers.`,
        sectors: startup.sectors,
        stage: startup.stage,
        location: startup.location,
        company_type: startup.company,
        funding_scope: startup.scope,
        funding_sought: startup.funding,
        readiness_score: startup.score,
        traction_signal: startup.traction,
        // Tier 2 (DK-9): only released to verified investors.
        contact_email: startup.email,
        pitch_deck_url: SAMPLE_DECK_URL,
        confidential_metrics: startup.metrics,
        use_of_funds: "Hiring two engineers and expanding pilots across the region.",
        website: `https://${startup.name.toLowerCase().replace(/[^a-z]+/g, "")}.example.com`,
        verification_status: "verified",
        verified_at: now,
        submitted_at: now,
        safe_claims_declared_at: now,
        // There is no `actively_raising` column; this timestamp is the "actively raising" confirmation.
        active_raise_confirmed_at: now,
      };
      const { data: existing } = await admin.from("startups").select("id").eq("owner_user_id", ownerId).order("created_at", { ascending: true }).limit(1).maybeSingle<{ id: string }>();
      const { error } = existing ? await admin.from("startups").update(row).eq("id", existing.id) : await admin.from("startups").insert(row);
      if (error) throw new Error(`startups (${startup.name}): ${error.message}`);
    }

    // Dev investors: forget earlier passes so the deck shows every fresh card straight away.
    const { data: devInvestors } = await admin.from("profiles").select("id").in("email", [PERSONA_EMAIL.verified_investor, PERSONA_EMAIL.unverified_investor]);
    const investorIds = (devInvestors ?? []).map((investor: { id: string }) => investor.id);
    if (investorIds.length > 0) {
      const { error } = await admin.from("saved_deals").delete().in("user_id", investorIds).eq("pipeline_status", "passed");
      if (error) throw new Error(`saved_deals: ${error.message}`);
    }

    return { success: true, message: `Seeded ${ids.length} approved founders and ${STARTUPS.length} live startups. Passed deals cleared for dev investors.` };
  } catch (error) {
    console.error("Dev seed failed:", error);
    return { success: false, error: error instanceof Error ? error.message : "Seeding failed." };
  }
}
