import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Service-role client. Server-only: it bypasses RLS, so never import it from client code.
export function getAdminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
