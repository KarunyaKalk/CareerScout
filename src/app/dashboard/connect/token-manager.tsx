"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertTriangle, KeyRound, Loader2 } from "lucide-react";
import { CopyField } from "@/components/copy-button";
import type { ConnectorCredential } from "@/lib/connectors";
import { claudeCodeCommand } from "@/lib/mcp/connect-instructions";
import { createCredential, revokeCredential, type CreateTokenState } from "./actions";

export function TokenManager({
  credentials,
  mcpUrl,
}: {
  credentials: ConnectorCredential[];
  mcpUrl: string;
}) {
  const [state, formAction, pending] = useActionState<CreateTokenState, FormData>(createCredential, {});

  return (
    <div className="space-y-6">
      <form action={formAction}>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}
          Create my connection key
        </button>
      </form>

      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>
      )}

      {state.token && (
        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="flex items-start gap-2 text-sm font-medium text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Copy this command now and run it in step 4. It contains your key, which is shown only once. Keep it
            private, like a password.
          </p>
          <CopyField value={claudeCodeCommand(mcpUrl, state.token)} label="Copy command" />
          <details className="text-xs text-amber-900">
            <summary className="cursor-pointer">Show the key on its own</summary>
            <div className="mt-2">
              <CopyField value={state.token} label="Copy key" />
            </div>
          </details>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold text-slate-700">Your keys</h3>
        {credentials.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No keys yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {credentials.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <span className="font-mono text-xs text-slate-500">…{c.id.slice(-8)}</span>
                  <span className="ml-3 text-slate-700">Created {formatDate(c.created_at)}</span>
                </div>
                {c.revoked_at ? (
                  <span className="text-xs font-medium text-slate-400">Revoked {formatDate(c.revoked_at)}</span>
                ) : (
                  <form action={revokeCredential}>
                    <input type="hidden" name="id" value={c.id} />
                    <RevokeButton />
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function RevokeButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
    >
      {pending ? "Revoking…" : "Revoke"}
    </button>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
}
