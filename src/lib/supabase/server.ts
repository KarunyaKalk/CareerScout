import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { getSupabasePublicEnv } from "./env";

// Server client for Server Components, Server Actions and Route Handlers.
// Acts as the signed-in user (anon key + session cookie), so RLS applies.
// Create a new client per request.
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase Auth reads the clock (token expiry). With Cache Components that must
  // not happen during prerendering, so mark everything after this as request-time IO.
  await io();
  const { url, anonKey } = getSupabasePublicEnv();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Safe to ignore: the proxy refreshes the session cookie.
        }
      },
    },
  });
}
