import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = { id: string; email: string };

// Data Access Layer: verifies the session with Supabase Auth on the server.
// Call this in every protected page, Server Action and Route Handler.
// Wrapped in React cache() so multiple calls in one request hit Auth once.
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { id: user.id, email: user.email ?? "" };
});
