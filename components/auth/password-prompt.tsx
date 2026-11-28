import PasswordCard from "@/components/auth/password-card";
import { createClient } from "@/lib/supabase/server";

/** Offers to set a password until the account has one. Hidden if the lookup fails (e.g. migration not applied). */
export async function PasswordPrompt() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.from("profiles").select("has_password").eq("id", user.id).maybeSingle<{ has_password: boolean }>();
  if (error || !data || data.has_password) return null;
  return <PasswordCard />;
}
