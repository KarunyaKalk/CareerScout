import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { KanbanSquare } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getTrackedJobs } from "@/lib/jobs";
import { APPLICATION_STATUSES } from "@/lib/statuses";
import { KanbanBoard } from "./kanban-board";

export const metadata: Metadata = { title: "Application Tracker · CareerScout Cloud" };

export default function TrackerPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Application tracker</h1>
      <p className="mt-1 text-sm text-slate-600">
        Every job you or Claude have scored, noted or given a status. Move cards as your applications progress.
      </p>
      <div className="mt-6">
        <Suspense fallback={<BoardSkeleton />}>
          <Board />
        </Suspense>
      </div>
    </div>
  );
}

async function Board() {
  const user = await requireUser();
  const jobs = await getTrackedJobs(user.id);

  if (jobs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
        <KanbanSquare className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
        <h2 className="mt-3 font-semibold">Nothing to track yet</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          Jobs appear here once Claude scores them or you set a status. Start by shortlisting jobs on the Jobs page.
        </p>
        <Link href="/dashboard/jobs" className="mt-4 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-500">
          Browse jobs →
        </Link>
      </div>
    );
  }

  return <KanbanBoard initialJobs={jobs} />;
}

function BoardSkeleton() {
  return (
    <div className="flex gap-4 overflow-hidden" aria-busy="true" aria-label="Loading tracker">
      {APPLICATION_STATUSES.map((s) => (
        <div key={s} className="w-64 shrink-0 space-y-3 rounded-xl border border-slate-200 bg-slate-100/70 p-3">
          <div className="h-5 w-20 animate-pulse rounded-full bg-slate-200" />
          <div className="h-20 animate-pulse rounded-lg bg-white" />
          <div className="h-20 animate-pulse rounded-lg bg-white" />
        </div>
      ))}
    </div>
  );
}
