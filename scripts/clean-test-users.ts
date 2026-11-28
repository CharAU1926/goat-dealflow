// One-time cleanup: delete every user and waitlist entry except the operator account.
// Usage:  npx tsx --env-file=.env.local scripts/clean-test-users.ts            (dry run, deletes nothing)
//         npx tsx --env-file=.env.local scripts/clean-test-users.ts --execute  (really deletes)
import { createClient } from "@supabase/supabase-js";

const KEEP = "beatscy1926@gmail.com";
const execute = process.argv.includes("--execute");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing.");
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function listAllUsers() {
  const users: { id: string; email?: string }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

async function main() {
  const users = await listAllUsers();
  const keeper = users.find((user) => user.email?.toLowerCase() === KEEP);
  if (!keeper) throw new Error(`${KEEP} not found in auth.users — aborting so nothing is deleted by mistake.`);

  const targets = users.filter((user) => user.id !== keeper.id);
  const { data: waitlist, error: waitlistError } = await admin.from("waitlist").select("email");
  if (waitlistError) throw waitlistError;
  const waitlistTargets = (waitlist ?? []).map((row) => row.email as string).filter((email) => email.toLowerCase() !== KEEP);

  console.log(`${execute ? "EXECUTE" : "DRY RUN"}: keeping ${KEEP}`);
  console.log(`Auth users to delete (${targets.length}):`);
  targets.forEach((user) => console.log(`  ${user.email ?? "(no email)"}  ${user.id}`));
  console.log(`Waitlist rows to delete (${waitlistTargets.length}):`);
  waitlistTargets.forEach((email) => console.log(`  ${email}`));
  if (!execute) return console.log("\nNothing deleted. Re-run with --execute to apply.");

  const ids = targets.map((user) => user.id);
  if (ids.length) {
    // operator_audit_logs references auth.users without ON DELETE CASCADE, so it must go first.
    for (const column of ["operator_id", "target_user_id"]) {
      const { error } = await admin.from("operator_audit_logs").delete().in(column, ids);
      if (error) throw new Error(`operator_audit_logs.${column}: ${error.message}`);
    }
    // Messages, notifications, contacts, saved deals, interests, evidence, referrals, startups and the
    // cofounder/investor/profile rows all cascade from auth.users, so deleting the auth user removes them.
  }

  let deletedUsers = 0;
  for (const user of targets) {
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) console.error(`  FAILED ${user.email}: ${error.message}`);
    else deletedUsers++;
  }

  let deletedWaitlist = 0;
  if (waitlistTargets.length) {
    const { data, error } = await admin.from("waitlist").delete().neq("email", KEEP).select("email");
    if (error) throw new Error(`waitlist: ${error.message}`);
    deletedWaitlist = data?.length ?? 0;
  }

  // Keep the operator invited and flagged as operator.
  const now = new Date().toISOString();
  const { error: inviteError } = await admin.from("waitlist").upsert({ email: KEEP, role: "founder", status: "invited", invited_at: now }, { onConflict: "email" });
  if (inviteError) console.error("waitlist upsert failed:", inviteError.message);
  const { error: roleError } = await admin.from("profiles").update({ role: "operator" }).eq("id", keeper.id);
  if (roleError) console.error("profile role update failed:", roleError.message);

  const { data: check } = await admin.from("profiles").select("email, role").eq("id", keeper.id).maybeSingle();
  const { data: wl } = await admin.from("waitlist").select("email, status, role").eq("email", KEEP).maybeSingle();
  console.log(`\nDeleted auth users: ${deletedUsers}/${targets.length}`);
  console.log(`Deleted waitlist rows: ${deletedWaitlist}`);
  console.log("Operator profile:", check);
  console.log("Operator waitlist:", wl);
  console.log("Remaining auth users:", (await listAllUsers()).length);
}

main().catch((error) => { console.error(error); process.exit(1); });
