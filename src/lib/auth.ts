import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = { id: string; email: string };

// Data Access Layer: verifies the session on the server.
// Call this in every protected page, Server Action and Route Handler.
// getClaims() checks the access token's signature (asymmetric ES256 key, JWKS cached
// in memory) and expiry locally, so it skips the network round trip getUser() makes
// to Supabase Auth on every request. Wrapped in React cache(): once per request.
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) redirect("/login");
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
});
