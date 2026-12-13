import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Briefcase, KanbanSquare, Plug, UserRound } from "lucide-react";
import { DemoBadge, ScoreBadge, StatusPill } from "@/components/job-badges";
import { requireUser } from "@/lib/auth";
import { getDashboardStats } from "@/lib/jobs";

export const metadata: Metadata = { title: "Dashboard · CareerScout Cloud" };

export default function DashboardPage() {
  return (
    <>
      <Suspense fallback={<div className="h-8 w-64 animate-pulse rounded bg-slate-200" />}>
        <Greeting />
      </Suspense>

      <Suspense fallback={<StatsSkeleton />}>
        <Stats />
      </Suspense>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card href="/dashboard/profile" icon={UserRound} title="Profile" body="Target roles, locations, skills and resume summary." />
        <Card href="/dashboard/jobs" icon={Briefcase} title="Jobs" body="Ranked jobs with editable fit notes and cover notes." />
        <Card href="/dashboard/tracker" icon={KanbanSquare} title="Application Tracker" body="Move applications from shortlisted to offer." />
        <Card href="/dashboard/connect" icon={Plug} title="Connect Claude" body="Step-by-step: let your Claude score and rank your jobs." />
      </div>
    </>
  );
}

async function Greeting() {
  const user = await requireUser();
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-600">Signed in as {user.email}</p>
    </div>
  );
}

async function Stats() {
  const user = await requireUser();
  const stats = await getDashboardStats(user.id);
  const tiles = [
    { label: "Jobs available", value: stats.totalJobs, href: "/dashboard/jobs?sort=recent" },
    { label: "Scored by Claude", value: stats.scored, href: "/dashboard/jobs" },
    { label: "Shortlisted", value: stats.byStatus.shortlisted, href: "/dashboard/jobs?status=shortlisted" },
    { label: "Applied", value: stats.byStatus.applied, href: "/dashboard/jobs?status=applied" },
    { label: "Interviews", value: stats.byStatus.interview, href: "/dashboard/jobs?status=interview" },
    { label: "Offers", value: stats.byStatus.offer, href: "/dashboard/jobs?status=offer" },
  ];

  return (
    <>
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="rounded-xl border border-slate-200 bg-white p-4 hover:border-indigo-300">
            <p className="text-2xl font-bold tabular-nums text-slate-900">{t.value}</p>
            <p className="mt-1 text-xs font-medium text-slate-500">{t.label}</p>
          </Link>
        ))}
      </div>

      <section className="mt-8 rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold">Top matches</h2>
          <Link href="/dashboard/jobs" className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
            All jobs →
          </Link>
        </div>
        {stats.topMatches.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-600">
            No scored jobs yet. Let your Claude rank them for you: it takes about 5 minutes to set up.{" "}
            <Link href="/dashboard/connect" className="font-semibold text-indigo-600">Show me how →</Link>
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {stats.topMatches.map((job) => (
              <li key={job.id} className="flex items-center gap-4 px-5 py-3">
                <ScoreBadge score={job.mine?.score} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{job.title}</p>
                  <p className="truncate text-xs text-slate-500">{job.company} · {job.location ?? "—"}</p>
                </div>
                {job.is_demo && <span className="hidden sm:inline"><DemoBadge /></span>}
                <StatusPill status={job.mine!.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Card({ href, icon: Icon, title, body }: { href: string; icon: typeof Briefcase; title: string; body: string }) {
  return (
    <Link href={href} className="group rounded-xl border border-slate-200 bg-white p-5 hover:border-indigo-300 hover:shadow-sm">
      <Icon className="h-5 w-5 text-indigo-600" aria-hidden />
      <h2 className="mt-3 flex items-center gap-1 font-semibold">
        {title}
        <ArrowRight className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </h2>
      <p className="mt-1 text-sm text-slate-600">{body}</p>
    </Link>
  );
}

function StatsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading stats">
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-white" />
        ))}
      </div>
      <div className="mt-8 h-48 animate-pulse rounded-xl bg-white" />
    </div>
  );
}
