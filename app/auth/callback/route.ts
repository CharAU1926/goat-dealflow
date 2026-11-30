import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { canAccessBeta, consumeAuthIntent, resolvePostLoginPath } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const loginError = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, request.url));

  const supabase = await createClient();

  // PKCE code from Google OAuth or the default magic-link email; token_hash covers custom email templates.
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return loginError(error.code?.startsWith("flow_state") ? "expired" : "link");
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return loginError("link");
  } else {
    if (!searchParams.has("error")) return loginError("auth");
    return loginError(searchParams.get("error_code") === "otp_expired" ? "link" : "expired");
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return loginError("auth");

  // WL-3: Google sign-in cannot be checked up front, so a non-invited user is signed back out here.
  if (!(await canAccessBeta(supabase, user.email))) {
    await supabase.auth.signOut();
    await consumeAuthIntent();
    return loginError("beta");
  }

  const intent = await consumeAuthIntent();
  return NextResponse.redirect(new URL(await resolvePostLoginPath(supabase, user, intent), request.url));
}
