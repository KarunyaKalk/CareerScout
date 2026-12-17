import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Archive, Clock, FlaskConical, SearchX, Sparkles } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { SCORING_PROMPT } from "@/lib/mcp/connect-instructions";
import { requireUser } from "@/lib/auth";
import { getJobsForUser, getResumeOptions, type JobCounts, type JobFilters, type ResumeOption } from "@/lib/jobs";
import { APPLICATION_STATUSES, STATUS_LABELS, isApplicationStatus } from "@/lib/statuses";
import { TRACK_LABELS } from "@/lib/format";
import { JobCard } from "./job-card";

export const metadata: Metadata = { title: "Jobs · CareerScout Cloud" };

type SearchParams = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string | undefined {
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
}

function parseFilters(sp: SearchParams): JobFilters {
  const minScore = Number(first(sp.min_score));
  const status = first(sp.status);
  const view = first(sp.view);
  const track = first(sp.track);
  return {
    view: view === "closed" || view === "history" ? view : "jobs",
    role: first(sp.role),
    location: first(sp.location),
    minScore: Number.isInteger(minScore) && minScore >= 1 && minScore <= 10 ? minScore : undefined,
    status: isApplicationStatus(status) ? status : undefined,
    track: track && Object.hasOwn(TRACK_LABELS, track) ? track : undefined,
    resume: first(sp.resume),
    sort: first(sp.sort) === "recent" ? "recent" : "relevance",
  };
}

export default function JobsPage({ searchParams }: PageProps<"/dashboard/jobs">) {
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Jobs</h1>
          <p className="mt-1 text-sm text-slate-600">
            Ranked by the match scores your Claude saved through MCP. Open a job to read and edit its notes.
          </p>
        </div>
        <Link href="/dashboard/tracker" className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
          Open application tracker →
        </Link>
      </div>
      <Suspense fallback={<JobsSkeleton />}>
        <JobsResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function JobsResults({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseFilters(await searchParams);
  const user = await requireUser();
  // Both queries run in parallel; the resume matcher waits for the resumes itself.
  const resumesPromise = getResumeOptions(user.id);
  const [resumes, { jobs, counts }] = await Promise.all([
    resumesPromise,
    getJobsForUser(user.id, filters, resumesPromise),
  ]);
  // A resume selection that no longer exists (e.g. it was deleted) is ignored.
  if (filters.resume && !(filters.resume === "all" ? resumes.length : resumes.some((r) => r.id === filters.resume))) {
    filters.resume = undefined;
  }
  const filtered = Boolean(filters.role || filters.location || filters.minScore || filters.status || filters.track || filters.resume);
  const view = filters.view ?? "jobs";
  // Closed jobs are never offered to Claude (list_new_jobs skips them), so they don't count as unscored.
  const unscored = jobs.filter((j) => j.mine?.score == null && !j.closed_at).length;
  const demoCount = jobs.filter((j) => j.is_demo).length;

  return (
    <>
      <ViewTabs filters={filters} counts={counts} />
      <Filters filters={filters} resumes={resumes} />

      {view === "jobs" && counts.closedPending > 0 && (
        <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <Clock className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <strong>
              {counts.closedPending} {counts.closedPending === 1 ? "posting has" : "postings have"} closed.
            </strong>{" "}
            Nothing is removed until you tell us you applied.
          </span>
          <Link href={viewHref(filters, "closed")} className="font-semibold text-amber-900 underline hover:text-amber-700">
            Review them
          </Link>
        </p>
      )}

      {demoCount > 0 && (
        <p className="mt-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            {demoCount} {demoCount === 1 ? "listing is" : "listings are"} <strong>fictional demo data</strong> for
            trying out CareerScout. They are not real job openings.
          </span>
        </p>
      )}

      {view === "jobs" && unscored > 0 && !filters.minScore && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <strong>
              {unscored} {unscored === 1 ? "job isn't" : "jobs aren't"} scored yet.
            </strong>{" "}
            Your Claude can rank them for you, best matches first.
          </span>
          <CopyButton value={SCORING_PROMPT} label="Copy prompt for Claude" />
          <Link href="/dashboard/connect" className="font-semibold text-indigo-700 underline hover:text-indigo-600">
            How to set it up
          </Link>
        </div>
      )}

      <p className="mt-6 text-sm text-slate-500" aria-live="polite">
        {jobs.length} {jobs.length === 1 ? "job" : "jobs"}
        {filtered ? " match your filters" : ""} · sorted by {filters.sort === "recent" ? "most recent" : "relevance"}
      </p>

      {jobs.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <SearchX className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
          <h2 className="mt-3 font-semibold">
            {filtered
              ? "No jobs match these filters"
              : view === "history"
                ? "Your History is empty"
                : view === "closed"
                  ? "No closed postings to review"
                  : "No jobs yet"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {view === "history" && !filtered
              ? "When a posting closes and you confirm you applied, it moves here."
              : view === "closed" && !filtered
                ? "You're all caught up."
                : filtered
              ? filters.resume
                ? "Try another resume, or edit its skills and job areas on your Profile page."
                : "Try a broader role or location, or a lower minimum score."
              : "New jobs appear here once they are collected."}
          </p>
          {filtered && (
            <Link href="/dashboard/jobs" className="mt-4 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-500">
              Clear filters
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      )}
    </>
  );
}

function viewHref(filters: JobFilters, view: "jobs" | "closed" | "history"): string {
  const params = new URLSearchParams();
  if (view !== "jobs") params.set("view", view);
  if (filters.role) params.set("role", filters.role);
  if (filters.location) params.set("location", filters.location);
  if (filters.minScore) params.set("min_score", String(filters.minScore));
  if (filters.status) params.set("status", filters.status);
  if (filters.track) params.set("track", filters.track);
  if (filters.resume) params.set("resume", filters.resume);
  if (filters.sort === "recent") params.set("sort", "recent");
  const qs = params.toString();
  return qs ? `/dashboard/jobs?${qs}` : "/dashboard/jobs";
}

function ViewTabs({ filters, counts }: { filters: JobFilters; counts: JobCounts }) {
  const current = filters.view ?? "jobs";
  const tabs = [
    { view: "jobs" as const, label: "All jobs", icon: null, count: null },
    { view: "closed" as const, label: "Closed · did you apply?", icon: Clock, count: counts.closedPending },
    { view: "history" as const, label: "History", icon: Archive, count: counts.history },
  ];
  return (
    <nav aria-label="Job lists" className="mt-6 flex flex-wrap gap-2 border-b border-slate-200">
      {tabs.map(({ view, label, icon: Icon, count }) => (
        <Link
          key={view}
          href={viewHref(filters, view)}
          aria-current={current === view ? "page" : undefined}
          className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium ${
            current === view ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
          {label}
          {count != null && count > 0 && (
            <span className="rounded-full bg-slate-100 px-1.5 text-xs font-semibold text-slate-700">{count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

const fieldClass =
  "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none";

function Filters({ filters, resumes }: { filters: JobFilters; resumes: ResumeOption[] }) {
  return (
    <Form
      action="/dashboard/jobs"
      key={JSON.stringify(filters)}
      className="mt-4 grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6"
    >
      {filters.view && filters.view !== "jobs" && <input type="hidden" name="view" value={filters.view} />}
      <div className="lg:col-span-2">
        <label htmlFor="resume" className="text-xs font-medium text-slate-600">Match my resume</label>
        {resumes.length > 0 ? (
          <select id="resume" name="resume" defaultValue={filters.resume ?? ""} className={fieldClass}>
            <option value="">Don&apos;t filter by resume</option>
            <option value="all">Any of my resumes</option>
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>{r.file_name}</option>
            ))}
          </select>
        ) : (
          <p className="mt-1 py-2 text-sm text-slate-500">
            <Link href="/dashboard/profile" className="font-semibold text-indigo-600 hover:text-indigo-500">Upload a resume</Link>{" "}
            to filter by your skills.
          </p>
        )}
      </div>
      <div className="lg:col-span-2">
        <label htmlFor="role" className="text-xs font-medium text-slate-600">Role</label>
        <input id="role" name="role" defaultValue={filters.role} placeholder="e.g. Engineer, Analyst" className={fieldClass} />
      </div>
      <div className="lg:col-span-2">
        <label htmlFor="location" className="text-xs font-medium text-slate-600">Location</label>
        <input id="location" name="location" defaultValue={filters.location} placeholder="e.g. Bengaluru" className={fieldClass} />
      </div>
      <div>
        <label htmlFor="track" className="text-xs font-medium text-slate-600">Job area</label>
        <select id="track" name="track" defaultValue={filters.track ?? ""} className={fieldClass}>
          <option value="">All areas</option>
          {Object.entries(TRACK_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="min_score" className="text-xs font-medium text-slate-600">Match score</label>
        <select id="min_score" name="min_score" defaultValue={filters.minScore ?? ""} className={fieldClass}>
          <option value="">Any</option>
          {[9, 8, 7, 6, 5].map((n) => (
            <option key={n} value={n}>{n}+</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="status" className="text-xs font-medium text-slate-600">Status</label>
        <select id="status" name="status" defaultValue={filters.status ?? ""} className={fieldClass}>
          <option value="">All</option>
          {APPLICATION_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="sort" className="text-xs font-medium text-slate-600">Sort by</label>
        <select id="sort" name="sort" defaultValue={filters.sort} className={fieldClass}>
          <option value="relevance">Relevance</option>
          <option value="recent">Most recent</option>
        </select>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-6">
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500">
          Apply filters
        </button>
        <Link href={viewHref({ sort: "relevance" }, filters.view ?? "jobs")} className="text-sm font-medium text-slate-600 hover:text-slate-900">Reset</Link>
      </div>
    </Form>
  );
}

function JobsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading jobs">
      <div className="mt-6 h-36 animate-pulse rounded-xl bg-white" />
      <div className="mt-6 space-y-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex gap-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="h-10 w-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
              <div className="h-6 w-48 animate-pulse rounded bg-slate-100" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
