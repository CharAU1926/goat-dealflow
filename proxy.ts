import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { REFERRAL_COOKIE, isReferralId } from "@/lib/referrals";

// Refreshes the Supabase session cookie and keeps signed-out visitors away from app routes.
// Pages and Server Actions still verify the user themselves; this is only the first check.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { pathname } = request.nextUrl;

  // REF-1 / REF-2: a `?ref=` partner id is parked in a session-only cookie (no maxAge, so it ends with
  // the browser session) and counted as one visit. The landing page has no session handling of its own.
  const ref = request.nextUrl.searchParams.get("ref");
  if (ref && isReferralId(ref) && request.cookies.get(REFERRAL_COOKIE)?.value !== ref) {
    try {
      const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: known } = await anon.rpc("record_referral_visit", { p_id: ref });
      if (known) {
        request.cookies.set(REFERRAL_COOKIE, ref);
        response = NextResponse.next({ request });
        response.cookies.set(REFERRAL_COOKIE, ref, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
      }
    } catch (error) {
      console.error("Referral visit tracking failed:", error);
    }
  }
  if (pathname === "/") {
    // When an attempt has expired, Supabase cannot tell where it started and returns it to the home page
    // with only an error code. Send those to the sign-in page, which explains what happened.
    const code = request.nextUrl.searchParams.get("error_code");
    if (!code) return response;
    return NextResponse.redirect(new URL(`/login?error=${code === "otp_expired" ? "link" : "expired"}`, request.url));
  }

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        const referral = response.cookies.get(REFERRAL_COOKIE);
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        if (referral) response.cookies.set(referral);
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();

  if (!user && pathname !== "/login") {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

// The landing page is matched only to capture `?ref=`; legal pages are not matched at all.
export const config = {
  matcher: ["/", "/login", "/onboarding/:path*", "/founder/:path*", "/investor/:path*", "/operator/:path*", "/deals/:path*", "/deck/:path*", "/pipeline/:path*", "/cofounders/:path*", "/messages/:path*"],
};
