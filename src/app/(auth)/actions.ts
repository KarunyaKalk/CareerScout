"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";

export type AuthState = { error?: string; message?: string; email?: string };

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

function parseCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = parseCredentials(formData);
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.message, email };

  redirect("/dashboard");
}

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = parseCredentials(formData);
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  // Must exactly match an entry in Supabase Auth -> URL Configuration -> Redirect URLs,
  // otherwise Supabase falls back to the Site URL.
  const siteUrl = getSiteUrl((await headers()).get("origin"));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${siteUrl}/auth/callback` },
  });
  const accountExists =
    "An account with this email already exists. Please log in instead.";
  // With email confirmation off, Supabase reports an existing email as an error.
  if (error?.code === "user_already_exists") return { error: accountExists, email };
  // Supabase's built-in mailer only sends a few confirmation emails per hour.
  if (error?.code === "over_email_send_rate_limit" || error?.status === 429) {
    return { error: "Too many sign-ups right now. Please try again in a few minutes.", email };
  }
  if (error) return { error: error.message, email };
  // With confirmation on, Supabase hides existing emails behind a fake success:
  // the returned user has no identities and no email is sent.
  if (data.user && data.user.identities?.length === 0) {
    return { error: accountExists, email };
  }

  // Email confirmation disabled: user is signed in immediately.
  if (data.session) redirect("/dashboard");

  return {
    message: "Check your inbox to confirm your email, then log in.",
    email,
  };
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
