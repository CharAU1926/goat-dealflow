import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth/auth-shell";
import { OperatorNav } from "@/components/operator/operator-nav";
import ShareReferral, { CopyReferralLink, MarkStaleControl } from "@/components/share-referral";
import { WaitlistTable, type WaitlistItem } from "@/components/operator/waitlist-table";
import { FounderCard, InvestorCard, ReviewFeedback, StartupCard, type FounderQueueItem, type InvestorQueueItem, type StartupQueueItem } from "@/components/operator/review-cards";
import { getProfile, type ProfileRow } from "@/lib/auth";
import { COMMITMENT_LABELS, COMPANY_TYPE_LABELS, isHttpUrl, isLinkedInProfileUrl, type CofounderProfileRow } from "@/lib/founder-profile";
import { INVESTOR_PROFILE_COLUMNS, INVESTOR_TYPE_LABELS, type InvestorProfileRow } from "@/lib/investor-verification";
import { COMPANY_TYPE_OPTIONS, STARTUP_COLUMNS, STARTUP_EVIDENCE, formatFunding, stageLabel, type StartupRow } from "@/lib/startups";
import { REFERRAL_COLUMNS, conversionRate, type ReferralRow } from "@/lib/referrals";
import { parseScreeningFlags } from "@/lib/screening";
import { createClient } from "@/lib/supabase/server";
import { WAITLIST_COLUMNS, WAITLIST_ROLES, WAITLIST_STATUSES, type WaitlistRow } from "@/lib/waitlist";

export const metadata: Metadata = { title: "Operator review | GOAT" };

type Contact = Pick<ProfileRow, "id" | "email" | "full_name">;

type StartupExtra = { description: string | null; use_of_funds: string | null; website: string | null; pitch_deck_url: string | null; contact_email: string | null };

// Rendered on the server so the timestamp text is identical on both sides (no hydration drift).
const formatDate = (value: string | null) => (value ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Nicosia" }).format(new Date(value)) : null);

function FilterGroup({ label, param, current, options, other }: { label: string; param: "role" | "status"; current: string | undefined; options: readonly string[]; other: Record<string, string | undefined> }) {
  const href = (value?: string) => {
    const query = new URLSearchParams({ tab: "waitlist" });
    for (const [key, entry] of Object.entries({ ...other, [param]: value })) if (entry) query.set(key, entry);
    return `/operator/review?${query}`;
  };
  return (
    <div className="flex items-center gap-2">
      <span className="text-slate-500">{label}</span>
      {[undefined, ...options].map((option) => (
        <Link key={option ?? "all"} href={href(option)} aria-current={current === option ? "true" : undefined} className={`rounded-full border px-2.5 py-1 capitalize transition-colors ${current === option ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-200" : "border-white/10 hover:text-white"}`}>{option ?? "All"}</Link>
      ))}
    </div>
  );
}

export default async function OperatorReviewPage({ searchParams }: PageProps<"/operator/review">) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Strict gate: anyone who is not an operator is sent to the public home page.
  const profile = await getProfile(supabase, user.id);
  if (profile?.role !== "operator") redirect("/");

  const params = await searchParams;
  const requestedTab = params.tab;
  const tab = requestedTab === "founders" || requestedTab === "startups" || requestedTab === "waitlist" || requestedTab === "share" ? requestedTab : "investors";
  const roleFilter = WAITLIST_ROLES.find((role) => role === params.role);
  const statusFilter = WAITLIST_STATUSES.find((status) => status === params.status);

  let waitlistQuery = supabase.from("waitlist").select(WAITLIST_COLUMNS).order("created_at", { ascending: false });
  if (roleFilter) waitlistQuery = waitlistQuery.eq("role", roleFilter);
  if (statusFilter) waitlistQuery = waitlistQuery.eq("status", statusFilter);

  const [investorQueue, founderQueue, startupQueue, waitlistQueue, waitingCount, referralQueue] = await Promise.all([
    supabase.from("investor_profiles").select(INVESTOR_PROFILE_COLUMNS).eq("verification_status", "pending_review").order("submitted_at", { ascending: true }).overrideTypes<InvestorProfileRow[]>(),
    supabase.from("cofounder_profiles").select("*").eq("visibility_status", "pending_review").order("submitted_at", { ascending: true }).overrideTypes<CofounderProfileRow[]>(),
    supabase.from("startups").select(`${STARTUP_COLUMNS}, description, use_of_funds, website, pitch_deck_url, contact_email`).eq("verification_status", "pending_review").order("submitted_at", { ascending: true }).overrideTypes<(StartupRow & StartupExtra)[]>(),
    tab === "waitlist" ? waitlistQuery.overrideTypes<WaitlistRow[]>() : Promise.resolve({ data: [] as WaitlistRow[], error: null }),
    supabase.from("waitlist").select("id", { count: "exact", head: true }).neq("status", "invited"),
    tab === "share" ? supabase.from("referrals").select(REFERRAL_COLUMNS).order("created_at", { ascending: false }).overrideTypes<ReferralRow[]>() : Promise.resolve({ data: [] as ReferralRow[], error: null }),
  ]);
  const queueError = investorQueue.error ?? founderQueue.error ?? startupQueue.error ?? waitlistQueue.error ?? waitingCount.error ?? referralQueue.error;
  if (queueError) console.error("Operator queue error:", queueError);
  const investors = investorQueue.data ?? [];
  const founders = founderQueue.data ?? [];
  const startups = startupQueue.data ?? [];

  const waitlistItems: WaitlistItem[] = (waitlistQueue.data ?? []).map((row) => ({
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status ?? "pending",
    signedUpAt: formatDate(row.created_at),
    invitedAt: row.invited_at ? `Invited ${formatDate(row.invited_at)}` : null,
  }));

  const referrals = referralQueue.data ?? [];
  const totalVisits = referrals.reduce((sum, row) => sum + row.visits_count, 0);
  const totalSignups = referrals.reduce((sum, row) => sum + row.signups_count, 0);

  const userIds = [...investors.map((row) => row.user_id), ...founders.map((row) => row.user_id), ...startups.map((row) => row.owner_user_id)];
  const { data: contactRows } = userIds.length > 0 ? await supabase.from("profiles").select("id, email, full_name").in("id", userIds).overrideTypes<Contact[]>() : { data: [] };
  const contacts = new Map((contactRows ?? []).map((contact) => [contact.id, contact]));

  const investorItems: InvestorQueueItem[] = investors.map((row) => ({
    userId: row.user_id,
    name: contacts.get(row.user_id)?.full_name || "Name not provided",
    email: contacts.get(row.user_id)?.email ?? "Email unavailable",
    typeLabel: (row.investor_type ? INVESTOR_TYPE_LABELS[row.investor_type] : "Investor"),
    firm: row.firm,
    title: row.title,
    regulatedAuthority: row.evidence?.regulatedAuthority ?? null,
    fundsStudentCompanies: row.funds_student_companies,
    // Applicant-supplied URLs are re-checked here so only http(s) links ever become clickable.
    links: (row.evidence?.capTableLinks ?? []).filter((link) => isHttpUrl(link)),
    evidenceFilePath: row.evidence_file_path,
    submittedAt: formatDate(row.submitted_at),
  }));

  const founderItems: FounderQueueItem[] = founders.map((row) => ({
    userId: row.user_id,
    name: row.name || contacts.get(row.user_id)?.full_name || "Name not provided",
    email: contacts.get(row.user_id)?.email ?? "Email unavailable",
    headline: row.headline ?? "",
    bio: row.bio ?? "",
    skills: row.skills ?? [],
    companyTypeLabel: row.company_type === "student" || row.company_type === "registered" ? COMPANY_TYPE_LABELS[row.company_type] : "Company type not set",
    linkedinUrl: row.linkedin_url && isLinkedInProfileUrl(row.linkedin_url) ? row.linkedin_url : null,
    details: [
      ["Location", row.location || "Not provided"],
      ["Role(s) sought", (row.roles_sought ?? []).join(", ") || "Not provided"],
      ["Commitment", row.commitment === "full_time" || row.commitment === "part_time" ? COMMITMENT_LABELS[row.commitment] : "Not provided"],
      ["Equity expectation", row.equity_max ? `${row.equity_min ?? 0}% – ${row.equity_max}%` : "Not provided"],
      ["Languages", (row.languages ?? []).join(", ") || "Not provided"],
    ],
    links: [row.github_url, row.portfolio_url].filter((url): url is string => Boolean(url && isHttpUrl(url))),
    submittedAt: formatDate(row.submitted_at),
    flags: parseScreeningFlags(row.screening_flags),
  }));

  const startupItems: StartupQueueItem[] = startups.map((row) => ({
    startupId: row.id,
    founderName: contacts.get(row.owner_user_id)?.full_name || "Name not provided",
    founderEmail: contacts.get(row.owner_user_id)?.email ?? "Email unavailable",
    name: row.name,
    oneLiner: row.one_liner,
    companyTypeLabel: row.company_type ? COMPANY_TYPE_OPTIONS[row.company_type] : "Company type not set",
    details: [
      ["Sector", (row.sectors ?? []).join(", ") || "Not provided"],
      ["Stage", stageLabel(row.stage)],
      ["Location", row.location ?? "Not provided"],
      ["Funding target", formatFunding(row.funding_sought)],
      ["Traction signal", row.traction_signal ?? "Not provided"],
      ...(row.company_type === "registered"
        ? ([["Legal name", row.legal_name ?? "Not provided"], ["Registration number", row.registration_number ?? "Not provided"], ["Country", row.registration_country ?? "Not provided"]] satisfies [string, string][])
        : []),
      ["Description", row.description || "Not provided"],
      ["Use of funds", row.use_of_funds || "Not provided"],
      ["Website", row.website || "Not provided"],
      ["Pitch deck link", row.pitch_deck_url || "Not provided"],
      ["Investor contact e-mail", row.contact_email || "Not provided"],
      ["Declarations", row.safe_claims_declared_at && row.active_raise_confirmed_at ? "Safe claims and active raise confirmed" : "Missing"],
    ],
    evidenceLabel: row.company_type ? STARTUP_EVIDENCE[row.company_type].label : "Evidence",
    evidenceFilePath: row.evidence_file_path,
    submittedAt: formatDate(row.submitted_at),
    flags: parseScreeningFlags(row.screening_flags),
  }));

  const tabs = [
    { key: "investors", label: "Pending Investors", count: investorItems.length, href: "/operator/review" },
    { key: "founders", label: "Pending Founders", count: founderItems.length, href: "/operator/review?tab=founders" },
    { key: "startups", label: "Pending Startups", count: startupItems.length, href: "/operator/review?tab=startups" },
    { key: "waitlist", label: "Waitlist", count: waitingCount.count ?? 0, href: "/operator/review?tab=waitlist" },
    { key: "share", label: "Share & Referrals", count: referrals.length, href: "/operator/review?tab=share" },
  ] as const;
  const flaggedCount = { founders: founderItems.filter((item) => item.flags.length > 0).length, startups: startupItems.filter((item) => item.flags.length > 0).length };
  const isEmpty = tab === "share" ? false : tab === "waitlist" ? waitlistItems.length === 0 : tabs.find(({ key }) => key === tab)?.count === 0;

  return (
    <AuthShell wide>
      <OperatorNav current={tab === "waitlist" ? "waitlist" : "queue"} />
      <div className="mb-8 mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">Operator console</p>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Review queue</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">Every decision is recorded in the audit log under your account.</p>
        </div>
        <form action={signOut}>
          <button type="submit" className="text-xs text-slate-500 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-emerald-300">Sign out</button>
        </form>
      </div>

      <nav aria-label="Review queues" className="mb-5 grid grid-cols-2 gap-1 sm:grid-cols-5 rounded-lg border border-white/10 bg-slate-900/70 p-1">
        {tabs.map(({ key, label, count, href }) => (
          <Link key={key} href={href} aria-current={tab === key ? "page" : undefined} className={`flex flex-col items-center justify-center gap-1 rounded-md px-2 py-2.5 text-center text-xs font-medium transition-colors sm:flex-row sm:gap-2 ${tab === key ? "bg-slate-700 text-white shadow-sm" : "text-slate-500 hover:text-slate-300"}`}>
            {label}
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${count > 0 ? "bg-emerald-400 font-semibold text-slate-950" : "bg-white/10 text-slate-400"}`}>{count}</span>
          </Link>
        ))}
      </nav>

      {queueError && <p role="alert" className="mb-5 rounded-xl border border-rose-300/25 bg-rose-300/5 p-4 text-sm text-rose-100">The queue could not be loaded: {queueError.message}</p>}

      {tab === "waitlist" && (
        <div className="mb-5 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-400">
          <FilterGroup label="Role" param="role" current={roleFilter} options={WAITLIST_ROLES} other={{ status: statusFilter }} />
          <FilterGroup label="Status" param="status" current={statusFilter} options={WAITLIST_STATUSES} other={{ role: roleFilter }} />
        </div>
      )}

      {(tab === "founders" || tab === "startups") && flaggedCount[tab] > 0 && <p className="mb-5 text-xs text-amber-200">{flaggedCount[tab]} of {tabs.find(({ key }) => key === tab)?.count} submissions have automated screening flags. Flags are advisory; review the details before deciding.</p>}

      <ReviewFeedback />

      <div className="space-y-5">
        {tab === "share" && (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                ["Links", String(referrals.length)],
                ["Visits", String(totalVisits)],
                ["Sign-ups", String(totalSignups)],
                ["Conversion", `${conversionRate(totalVisits, totalSignups).toFixed(1)}%`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-white/10 bg-slate-900 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
                  <p className="mt-1 text-2xl font-semibold text-white">{value}</p>
                </div>
              ))}
            </div>
            <p className="text-xs leading-5 text-slate-500">K-factor here is sign-ups per tracked link ({referrals.length > 0 ? (totalSignups / referrals.length).toFixed(2) : "0.00"}); conversion is sign-ups divided by visits. Sign-ups count waitlist joins and new accounts, once per person per link.</p>
            <ShareReferral />
            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-900">
              <table className="w-full text-left text-sm">
                <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                  <tr><th className="p-3 font-semibold">Partner</th><th className="p-3 font-semibold">Link ID</th><th className="p-3 text-right font-semibold">Visits</th><th className="p-3 text-right font-semibold">Sign-ups</th><th className="p-3 text-right font-semibold">Conv.</th><th className="p-3 font-semibold">Created</th><th className="p-3" /></tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {referrals.map((row) => (
                    <tr key={row.id}>
                      <td className="p-3 text-white">{row.source_label}</td>
                      <td className="p-3 font-mono text-xs">{row.id}</td>
                      <td className="p-3 text-right">{row.visits_count}</td>
                      <td className="p-3 text-right">{row.signups_count}</td>
                      <td className="p-3 text-right">{conversionRate(row.visits_count, row.signups_count).toFixed(1)}%</td>
                      <td className="p-3 text-xs text-slate-500">{formatDate(row.created_at)}</td>
                      <td className="p-3 text-right"><CopyReferralLink referralId={row.id} /></td>
                    </tr>
                  ))}
                  {referrals.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-slate-500">No partner links yet. Generate one above.</td></tr>}
                </tbody>
              </table>
            </div>
            <MarkStaleControl />
          </>
        )}
        {tab === "waitlist" && waitlistItems.length > 0 && <WaitlistTable items={waitlistItems} />}
        {tab === "investors" && investorItems.map((item) => <InvestorCard key={item.userId} item={item} />)}
        {tab === "founders" && founderItems.map((item) => <FounderCard key={item.userId} item={item} />)}
        {tab === "startups" && startupItems.map((item) => <StartupCard key={item.startupId} item={item} />)}
        {isEmpty && !queueError && <p className="rounded-2xl border border-white/10 bg-slate-900 p-8 text-center text-sm text-slate-500">Nothing is waiting for review in this queue.</p>}
      </div>
    </AuthShell>
  );
}
