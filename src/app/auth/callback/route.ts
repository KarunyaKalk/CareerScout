import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

// Handles email confirmation links from Supabase Auth.
// - PKCE flow (default for @supabase/ssr): ?code=...  -> exchangeCodeForSession
// - Token-hash flow (custom email template): ?token_hash=...&type=... -> verifyOtp
// Redirects use the request's own origin, so http://localhost stays http.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const fail = (reason: string) =>
    NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(reason)}`);

  // Supabase reports problems (e.g. expired link) as query params.
  if (searchParams.get("error") || searchParams.get("error_code")) {
    return fail(searchParams.get("error_code") ?? "confirmation_failed");
  }

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/dashboard`);
    // Usually: link opened in a different browser than signup (no PKCE verifier cookie).
    return fail("exchange_failed");
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(`${origin}/dashboard`);
    return fail("confirmation_failed");
  }

  return fail("missing_code");
}
