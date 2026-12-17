import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Bot, CheckCircle2, ChevronDown, Circle, Database, Info, LayoutList, ShieldCheck } from "lucide-react";
import { CopyField } from "@/components/copy-button";
import { requireUser } from "@/lib/auth";
import { listConnectorTokens } from "@/lib/connectors";
import { getSiteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";
import {
  CLAUDE_CODE_INSTALL,
  CLAUDE_CODE_INSTALL_NPM,
  SCORING_PROMPT,
  claudeCodeCommand,
} from "@/lib/mcp/connect-instructions";
import { TokenManager } from "./token-manager";

export const metadata: Metadata = { title: "Connect Claude · CareerScout Cloud" };

const TOOLS = [
  ["get_profile", "Read your target roles, locations, skills and resumes"],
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
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Let Claude score your jobs</h1>
        <p className="mt-1 text-sm text-slate-600">
          CareerScout finds the jobs. <strong>Your own Claude</strong> reads your profile, scores every job from 1 to 10
          and writes why, plus a short cover note. The results appear on your Jobs page. Setup takes about 5 minutes,
          once.
        </p>
      </div>

      <HowItWorks />

      <Suspense fallback={<div className="h-28 animate-pulse rounded-xl bg-slate-100" />}>
        <Progress />
      </Suspense>

      <Section step="1" title="Fill in your profile">
        <p className="text-sm text-slate-600">
          Claude scores jobs against your profile, so the better it is, the better the scores. Upload your resume and add
          your target roles, preferred locations and skills (comma-separated, e.g. <em>Python, SQL, React</em>).
        </p>
        <Link
          href="/dashboard/profile"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-500"
        >
          Open my profile <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </Section>

      <Section step="2" title="Install Claude Code (skip if you have it)">
        <p className="text-sm text-slate-600">
          Claude Code is Anthropic&apos;s Claude app for the terminal. It needs a Claude Pro or Max plan, or an
          Anthropic Console account. On a Mac, open <strong>Terminal</strong> (press ⌘ Space, type
          &ldquo;Terminal&rdquo;) and run:
        </p>
        <div className="mt-3">
          <CopyField value={CLAUDE_CODE_INSTALL} label="Copy" />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Or, if you have Node.js 18+: <code className="font-mono">{CLAUDE_CODE_INSTALL_NPM}</code>. Windows and other
          options:{" "}
          <a
            href="https://docs.claude.com/en/docs/claude-code/setup"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-indigo-600 underline"
          >
            Claude Code setup guide
          </a>
          . Then run <code className="font-mono">claude</code> once and sign in.
        </p>
      </Section>

      <Section step="3" title="Create your personal connection key">
        <p className="mb-4 text-sm text-slate-600">
          The key lets Claude see <strong>only your</strong> CareerScout data. Click the button: we&apos;ll give you one
          ready-made command to copy.
        </p>
        <Suspense fallback={<div className="h-24 animate-pulse rounded-lg bg-slate-100" />}>
          <Credentials mcpUrl={mcpUrl} />
        </Suspense>
      </Section>

      <Section step="4" title="Connect Claude to CareerScout">
        <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-600">
          <li>
            Paste the command from step 3 into <strong>Terminal</strong> and press Enter. You only do this once.
          </li>
          <li>
            Start Claude: type <code className="font-mono text-xs">claude</code> and press Enter. (If Claude was already
            open, quit it with <code className="font-mono text-xs">/exit</code> and start it again so it picks up the
            connection.)
          </li>
          <li>
            Type <code className="font-mono text-xs">/mcp</code>. You should see <strong>careerscout ✔ connected</strong>.
          </li>
        </ol>
      </Section>

      <Section step="5" title="Ask Claude to score your jobs">
        <p className="text-sm text-slate-600">Copy this message and send it to Claude:</p>
        <div className="mt-3">
          <CopyField value={SCORING_PROMPT} label="Copy prompt" wrap />
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Claude will ask before using each CareerScout tool. Choose <strong>&ldquo;Yes, and don&apos;t ask
          again&rdquo;</strong> so it can work through all your jobs without stopping. It takes a few minutes.
        </p>
      </Section>

      <Section step="6" title="See your ranked jobs">
        <p className="text-sm text-slate-600">
          Refresh the Jobs page: each job now has a score, best matches first. Open <strong>Details &amp; notes</strong>{" "}
          to read and edit Claude&apos;s reasoning and cover note. Run step 5 again any time new jobs arrive (we collect
          new jobs every 2 hours).
        </p>
        <Link
          href="/dashboard/jobs"
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Go to my jobs <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </Section>

      <Faq mcpUrl={mcpUrl} />
    </div>
  );
}

function HowItWorks() {
  const steps = [
    { icon: Database, title: "CareerScout", body: "collects fresher jobs in India and keeps your profile" },
    { icon: Bot, title: "Your Claude", body: "reads them and scores each job for you" },
    { icon: LayoutList, title: "Jobs page", body: "shows the scores, notes and cover notes, all editable" },
  ];
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map(({ icon: Icon, title, body }, i) => (
        <li key={title} className="relative rounded-xl border border-slate-200 bg-white p-4">
          <Icon className="h-5 w-5 text-indigo-600" aria-hidden />
          <p className="mt-2 text-sm font-semibold">{title}</p>
          <p className="mt-0.5 text-xs text-slate-600">{body}</p>
          {i < steps.length - 1 && (
            <ArrowRight className="absolute -right-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-slate-400 sm:block" aria-hidden />
          )}
        </li>
      ))}
    </ol>
  );
}

async function Progress() {
  const user = await requireUser();
  const supabase = await createClient();
  const [profileRes, resumesRes, jobsRes, scoredRes, credentials] = await Promise.all([
    supabase.from("profiles").select("target_roles, skills, resume_summary").eq("user_id", user.id).maybeSingle(),
    supabase.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    // Open jobs only on both sides, so closed jobs never stop progress reaching 100%.
    supabase.from("jobs").select("id", { count: "exact", head: true }).is("closed_at", null),
    supabase
      .from("user_jobs")
      .select("job_id, jobs!inner(closed_at)", { count: "exact", head: true })
      .eq("user_id", user.id)
      .not("score", "is", null)
      .is("jobs.closed_at", null),
    listConnectorTokens(user.id),
  ]);

  const p = profileRes.data;
  const profileReady =
    (resumesRes.count ?? 0) > 0 || Boolean(p && (p.skills.length > 0 || p.resume_summary) && p.target_roles.length > 0);
  const hasKey = credentials.some((c) => !c.revoked_at);
  const total = jobsRes.count ?? 0;
  const scored = Math.min(scoredRes.count ?? 0, total);

  const items = [
    { done: profileReady, label: "Profile or resume added", step: "1" },
    { done: hasKey, label: "Connection key created", step: "3" },
    {
      done: total > 0 && scored >= total,
      label: total > 0 ? `${scored} of ${total} jobs scored by Claude` : "Jobs scored by Claude",
      step: "5",
    },
  ];
  const pct = total > 0 ? Math.round((scored / total) * 100) : 0;

  return (
    <section aria-label="Your setup progress" className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-5">
      <h2 className="text-sm font-semibold text-indigo-950">Your progress</h2>
      <ul className="mt-3 space-y-2">
        {items.map((it) => (
          <li key={it.label} className="flex items-center gap-2 text-sm">
            {it.done ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            )}
            <span className={it.done ? "text-slate-700" : "text-slate-900"}>{it.label}</span>
            {!it.done && <span className="text-xs text-slate-500">· step {it.step}</span>}
            <span className="sr-only">{it.done ? "(done)" : "(to do)"}</span>
          </li>
        ))}
      </ul>
      {total > 0 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-indigo-100" aria-hidden>
          <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
        </div>
      )}
      {hasKey && scored > 0 && scored < total && (
        <p className="mt-3 text-xs text-indigo-900">
          Claude is connected and has scored some jobs. Send the step 5 message again to score the rest.
        </p>
      )}
    </section>
  );
}

function Faq({ mcpUrl }: { mcpUrl: string }) {
  const items: [string, React.ReactNode][] = [
    [
      "Claude says it doesn't have CareerScout tools",
      <>
        Claude only loads connections when it starts. Quit with <code className="font-mono text-xs">/exit</code>, run{" "}
        <code className="font-mono text-xs">claude</code> again, and check <code className="font-mono text-xs">/mcp</code>.
        Run Claude in the same folder where you ran the step 3 command.
      </>,
    ],
    [
      "/mcp shows careerscout as failed, or “401 Unauthorized”",
      <>
        The key was mistyped or revoked. Create a new key in step 3, then in Terminal run{" "}
        <code className="font-mono text-xs">claude mcp remove careerscout</code> and paste the new command.
      </>,
    ],
    [
      "“careerscout already exists” when pasting the command",
      <>
        Run <code className="font-mono text-xs">claude mcp remove careerscout</code> first, then paste the command again.
      </>,
    ],
    [
      "Claude stopped before scoring every job",
      <>Send the step 5 message again. It only picks up jobs that are not scored yet, so nothing is done twice.</>,
    ],
    [
      "I don't agree with a score",
      <>Open the job&apos;s <strong>Details &amp; notes</strong> on the Jobs page and change the match score or the notes, then click Save. Your edits are kept until Claude scores the job again.</>,
    ],
    [
      "Can I use Claude.ai or the Claude Desktop app instead?",
      <>
        Not yet. Their custom connectors sign in with OAuth, which CareerScout doesn&apos;t support yet. Use Claude Code
        for now.
      </>,
    ],
    [
      "Is my data safe? Does CareerScout use AI?",
      <>
        CareerScout never runs AI itself; all scoring happens in your own Claude. Your key only gives access to your
        own data, we store just a fingerprint (hash) of it, and revoking it in step 3 cuts Claude off immediately.
      </>,
    ],
  ];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="flex items-center gap-2 font-semibold">
        <Info className="h-4 w-4 text-indigo-600" aria-hidden /> Help &amp; troubleshooting
      </h2>
      <div className="mt-3 divide-y divide-slate-100">
        {items.map(([q, a]) => (
          <details key={q} className="group py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-slate-800">
              {q}
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden />
            </summary>
            <p className="mt-2 text-sm text-slate-600">{a}</p>
          </details>
        ))}
        <details open className="group py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-slate-800">
            For developers: endpoint and tools
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-3 space-y-3">
            <CopyField value={mcpUrl} label="Copy URL" />
            <p className="flex items-start gap-2 text-xs text-slate-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                MCP over Streamable HTTP. Authenticate with{" "}
                <code className="font-mono">Authorization: Bearer &lt;key&gt;</code>. Generic command:{" "}
                <code className="font-mono">{claudeCodeCommand(mcpUrl, "<YOUR_KEY>")}</code>
              </span>
            </p>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {TOOLS.map(([name, desc]) => (
                <li key={name} className="rounded-lg border border-slate-200 px-3 py-2">
                  <code className="font-mono text-xs font-semibold text-indigo-700">{name}</code>
                  <p className="mt-0.5 text-xs text-slate-600">{desc}</p>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>
    </section>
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
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
          {step}
        </span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}
