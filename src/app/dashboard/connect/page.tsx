import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckCircle2, Info } from "lucide-react";
import { CopyField } from "@/components/copy-button";
import { requireUser } from "@/lib/auth";
import { listConnectorTokens } from "@/lib/connectors";
import { getSiteUrl } from "@/lib/site-url";
import { claudeCodeCommand } from "@/lib/mcp/connect-instructions";
import { TokenManager } from "./token-manager";

export const metadata: Metadata = { title: "Connect Claude · CareerScout Cloud" };

const TOOLS = [
  ["get_profile", "Read your target roles, locations, skills and resume summary"],
  ["save_profile", "Update your profile"],
  ["list_new_jobs", "Fetch jobs you have not scored yet"],
  ["submit_scores", "Save fit scores, fit notes and cover notes"],
  ["search_jobs", "Search jobs with your scores, notes and status"],
  ["update_application", "Change application status or edit notes"],
  ["refresh_jobs", "Check job collection status"],
] as const;

export default function ConnectPage() {
  const mcpUrl = `${getSiteUrl()}/api/mcp`;

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Connect Claude</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your own Claude evaluates jobs against your profile and saves scores and notes here through MCP.
          CareerScout never runs AI itself.
        </p>
      </div>

      <Section step="1" title="MCP endpoint">
        <CopyField value={mcpUrl} label="Copy URL" />
        <p className="mt-2 text-xs text-slate-500">
          Streamable HTTP transport. Authenticate with <code className="font-mono">Authorization: Bearer &lt;credential&gt;</code>.
        </p>
      </Section>

      <Section step="2" title="Create a connector credential">
        <p className="mb-4 text-sm text-slate-600">
          Each credential gives Claude access to your CareerScout data only. Revoke it at any time; Claude loses access immediately.
        </p>
        <Suspense fallback={<div className="h-24 animate-pulse rounded-lg bg-slate-100" />}>
          <Credentials mcpUrl={mcpUrl} />
        </Suspense>
      </Section>

      <Section step="3" title="Add it to Claude Code">
        <p className="text-sm text-slate-600">Run this in a terminal, replacing the placeholder with your credential:</p>
        <div className="mt-3">
          <CopyField value={claudeCodeCommand(mcpUrl, "<YOUR_CREDENTIAL>")} label="Copy" />
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Then check it with <code className="font-mono text-xs">claude mcp list</code> and ask Claude:
          <em> “Use CareerScout to get my profile, score my new jobs and save the results.”</em>
        </p>
      </Section>

      <Section step="?" title="Compatibility">
        <ul className="space-y-3 text-sm text-slate-700">
          <li className="flex gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
            <span>
              <strong>Claude Code</strong>: supported. Uses the bearer credential via <code className="font-mono text-xs">--header</code>.
            </span>
          </li>
          <li className="flex gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            <span>
              <strong>Claude.ai / Claude Desktop custom connectors</strong>: not supported yet. Those connectors
              authenticate with OAuth (or no auth) and have no field for a bearer credential. OAuth support is planned.
            </span>
          </li>
        </ul>
      </Section>

      <Section step="i" title="Available tools">
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {TOOLS.map(([name, desc]) => (
            <li key={name} className="rounded-lg border border-slate-200 px-3 py-2">
              <code className="font-mono text-xs font-semibold text-indigo-700">{name}</code>
              <p className="mt-0.5 text-xs text-slate-600">{desc}</p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

async function Credentials({ mcpUrl }: { mcpUrl: string }) {
  const user = await requireUser();
  const credentials = await listConnectorTokens(user.id);
  return <TokenManager credentials={credentials} mcpUrl={mcpUrl} />;
}

function Section({ step, title, children }: { step: string; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="flex items-center gap-3 font-semibold">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
          {step}
        </span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}
