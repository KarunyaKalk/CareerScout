import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Per-user MCP connector credentials.
// - Raw token: "csk_" + 32 random bytes (base64url). Shown to the user once, never stored.
// - Stored:    SHA-256 hex hash in connector_credentials.token_hash.
// connector_credentials has no client grants/RLS policies, so all access goes
// through the service-role client here, always scoped by an authenticated user id.

const TOKEN_PREFIX = "csk_";
const MAX_ACTIVE_TOKENS = 5;

export type ConnectorCredential = {
  id: string;
  created_at: string;
  revoked_at: string | null;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function generateToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

/** Creates a credential for `userId` and returns the raw token (only time it exists). */
export async function createConnectorToken(
  userId: string,
): Promise<{ token: string } | { error: string }> {
  const admin = createAdminClient();

  const { count, error: countError } = await admin
    .from("connector_credentials")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("revoked_at", null);
  if (countError) return { error: "Could not create a credential. Try again." };
  if ((count ?? 0) >= MAX_ACTIVE_TOKENS) {
    return { error: `You can have at most ${MAX_ACTIVE_TOKENS} active credentials. Revoke one first.` };
  }

  const token = generateToken();
  const { error } = await admin
    .from("connector_credentials")
    .insert({ user_id: userId, token_hash: hashToken(token) });
  if (error) return { error: "Could not create a credential. Try again." };

  return { token };
}

export async function listConnectorTokens(userId: string): Promise<ConnectorCredential[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("connector_credentials")
    .select("id, created_at, revoked_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Failed to load connector credentials");
  return data ?? [];
}

export async function revokeConnectorToken(userId: string, credentialId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("connector_credentials")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", credentialId)
    .eq("user_id", userId) // never revoke another user's credential
    .is("revoked_at", null)
    .select("id");
  return !error && (data?.length ?? 0) > 0;
}

/** Resolves a raw bearer token to its owner's user id, or null if unknown/revoked. */
export async function resolveConnectorToken(token: string): Promise<string | null> {
  if (!token.startsWith(TOKEN_PREFIX) || token.length < 40 || token.length > 100) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("connector_credentials")
    .select("user_id")
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .maybeSingle();
  if (error || !data) return null;
  return data.user_id as string;
}
