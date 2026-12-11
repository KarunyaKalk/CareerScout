"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createConnectorToken, revokeConnectorToken } from "@/lib/connectors";

export type CreateTokenState = { token?: string; error?: string };

export async function createCredential(): Promise<CreateTokenState> {
  const user = await requireUser();
  const result = await createConnectorToken(user.id);
  refresh();
  // The raw token is returned to this user's browser exactly once and never stored.
  return "token" in result ? { token: result.token } : { error: result.error };
}

export async function revokeCredential(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  await revokeConnectorToken(user.id, id.data); // scoped to this user's credentials
  refresh();
}
