import "server-only";
import { createClient } from "@/lib/supabase/server";
import { matchJob, type ResumeMatcher } from "@/lib/resume/extract";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@/lib/statuses";

// Web-app data access for jobs. Uses the user's own Supabase session, so RLS
// limits user_jobs to the signed-in user (jobs are globally readable).

// Lists leave out the description (often several KB per job): the job card loads it
// only when "Details" is opened. It is fetched only when a resume filter needs it.
const JOB_COLUMNS =
  "id, company, title, location, posted_date, source, apply_link, track, is_direct_ats, first_seen, closed_at, closed_reason";
const USER_JOB_COLUMNS = "score, fit_notes, cover_note, status, user_note, scored_at, updated_at, closed_answer";
const MAX_JOBS = 300;

export type MyJobData = {
  score: number | null;
  fit_notes: string | null;
  cover_note: string | null;
  status: ApplicationStatus;
  user_note: string | null;
  scored_at: string | null;
  updated_at: string;
  /** Answer to "Did you apply?" once the posting closed. 'applied' = in History. */
  closed_answer: ClosedAnswer | null;
};

export type ClosedAnswer = "applied" | "not_applied";

export type JobView = {
  id: string;
  company: string;
  title: string;
  location: string | null;
  posted_date: string | null;
  source: string;
  apply_link: string;
  /** Only loaded when a resume filter needs it; cards fetch it on demand. */
  description?: string | null;
  track: string | null;
  is_direct_ats: boolean;
  first_seen: string;
  /** Set when the posting is no longer listed ('delisted') or too old ('expired'). Never deleted. */
  closed_at: string | null;
  closed_reason: "delisted" | "expired" | null;
  is_demo: boolean;
  mine: MyJobData | null;
  /** Resume skills the job mentions; set only when a resume filter is active. */
  resume_match?: string[];
};

export type JobSort = "relevance" | "recent";
/** jobs: everything not in History · closed: closed postings awaiting "Did you apply?" · history: applied + closed. */
export type JobListView = "jobs" | "closed" | "history";
export type JobFilters = {
  role?: string;
  location?: string;
  minScore?: number;
  status?: ApplicationStatus;
  /** Job area: software, data, product, design or marketing. */
  track?: string;
  /** "all" (every uploaded resume) or a resume id. */
  resume?: string;
  sort: JobSort;
  view?: JobListView;
};

export type ResumeOption = { id: string; file_name: string; skills: string[]; tracks: string[] };

export async function getResumeOptions(userId: string): Promise<ResumeOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("resumes")
    .select("id, file_name, skills, tracks")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw new Error("Failed to load resumes");
  return data ?? [];
}

/** Combined skills + tracks of the selected resume(s); null if the selection matches none. */
export function resumeMatcher(resumes: ResumeOption[], selection: string): ResumeMatcher | null {
  const chosen = selection === "all" ? resumes : resumes.filter((r) => r.id === selection);
  if (chosen.length === 0) return null;
  const skills = new Map<string, string>();
  for (const r of chosen) for (const sk of r.skills) skills.set(sk.toLowerCase(), sk);
  return { skills: [...skills.values()], tracks: [...new Set(chosen.flatMap((r) => r.tracks))] };
}

type JobRow = Omit<JobView, "is_demo" | "mine">;

function toView(job: JobRow, mine: MyJobData | null): JobView {
  return { ...job, is_demo: job.source === "demo_seed", mine };
}

// Removes characters with meaning in PostgREST filter syntax / LIKE patterns.
function sanitize(input: string | undefined): string {
  return (input ?? "").replace(/[%*,().:"'\\_]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

function recency(job: JobView): number {
  return Date.parse(job.posted_date ?? job.first_seen) || 0;
}

export function sortJobs(jobs: JobView[], sort: JobSort): JobView[] {
  return [...jobs].sort((a, b) => {
    if (sort === "relevance") {
      // Scored jobs first, highest score first; ties and unscored by recency.
      const diff = (b.mine?.score ?? 0) - (a.mine?.score ?? 0);
      if (diff !== 0) return diff;
    }
    return recency(b) - recency(a);
  });
}

export type JobCounts = { closedPending: number; history: number };

export const isInHistory = (job: JobView) => job.mine?.closed_answer === "applied";
export const needsClosedAnswer = (job: JobView) => Boolean(job.closed_at) && !job.mine?.closed_answer;

export async function getJobsForUser(
  userId: string,
  filters: JobFilters,
  resumes: ResumeOption[] | Promise<ResumeOption[]> = [],
): Promise<{ jobs: JobView[]; counts: JobCounts }> {
  const supabase = await createClient();
  const columns = filters.resume ? `${JOB_COLUMNS}, description` : JOB_COLUMNS;
  let query = supabase
    .from("jobs")
    .select(`${columns}, user_jobs(${USER_JOB_COLUMNS})`)
    .eq("user_jobs.user_id", userId) // RLS already enforces this; explicit for clarity
    .order("first_seen", { ascending: false })
    .limit(MAX_JOBS);

  const role = sanitize(filters.role);
  if (role) query = query.ilike("title", `%${role}%`);
  const location = sanitize(filters.location);
  if (location) query = query.ilike("location", `%${location}%`);
  if (filters.track) query = query.eq("track", filters.track);

  const { data, error } = await query;
  if (error) throw new Error("Failed to load jobs");

  const all = (data ?? []).map((row) => {
    const { user_jobs, ...job } = row as unknown as JobRow & { user_jobs: MyJobData[] | null };
    return toView(job, user_jobs?.[0] ?? null);
  });
  const counts: JobCounts = {
    closedPending: all.filter(needsClosedAnswer).length,
    history: all.filter(isInHistory).length,
  };

  const view = filters.view ?? "jobs";
  const matcher = filters.resume ? resumeMatcher(await resumes, filters.resume) : null;
  const filtered = all.filter((job) => {
    if (view === "history" ? !isInHistory(job) : isInHistory(job)) return false;
    if (view === "closed" && !needsClosedAnswer(job)) return false;
    if (filters.minScore && (job.mine?.score ?? 0) < filters.minScore) return false;
    if (filters.status && (job.mine?.status ?? "new") !== filters.status) return false;
    if (matcher) {
      const matched = matchJob({ title: job.title, description: job.description ?? null, track: job.track }, matcher);
      if (!matched) return false;
      job.resume_match = matched;
    }
    return true;
  });
  // The client never needs descriptions in the list.
  for (const job of filtered) delete job.description;

  let sorted = sortJobs(filtered, filters.sort);
  if (matcher && filters.sort === "relevance") {
    // With a resume filter: score first (stable sort keeps it), then most matched skills.
    sorted = sorted.sort(
      (a, b) =>
        (b.mine?.score ?? 0) - (a.mine?.score ?? 0) ||
        (b.resume_match?.length ?? 0) - (a.resume_match?.length ?? 0),
    );
  }
  // Open postings first; closed ones (still kept until the user answers) after them.
  if (view === "jobs") sorted = [...sorted.filter((j) => !j.closed_at), ...sorted.filter((j) => j.closed_at)];
  return { jobs: sorted, counts };
}

/** Full description of one job, for the card's "Details" panel. */
export async function getJobDescription(jobId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("jobs").select("description").eq("id", jobId).maybeSingle();
  if (error) throw new Error("Failed to load description");
  return data?.description ?? null;
}

/** Jobs the user has interacted with (scored, noted or status set), for the tracker. */
export async function getTrackedJobs(userId: string): Promise<JobView[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_jobs")
    .select(`${USER_JOB_COLUMNS}, jobs!inner(${JOB_COLUMNS})`)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) throw new Error("Failed to load applications");

  return (data ?? []).map((row) => {
    const { jobs, ...mine } = row as unknown as MyJobData & { jobs: JobRow };
    return toView(jobs, mine);
  });
}

export type DashboardStats = {
  totalJobs: number;
  scored: number;
  byStatus: Record<ApplicationStatus, number>;
  topMatches: JobView[];
};

export async function getDashboardStats(userId: string): Promise<DashboardStats> {
  const supabase = await createClient();
  const [{ count, error: countError }, tracked] = await Promise.all([
    supabase.from("jobs").select("id", { count: "exact", head: true }),
    getTrackedJobs(userId),
  ]);
  if (countError) throw new Error("Failed to load stats");

  const byStatus = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, 0])) as Record<ApplicationStatus, number>;
  for (const job of tracked) byStatus[job.mine!.status]++;

  return {
    totalJobs: count ?? 0,
    scored: tracked.filter((j) => j.mine?.score != null).length,
    byStatus,
    topMatches: sortJobs(
      tracked.filter((j) => j.mine?.score != null && !["rejected", "archived"].includes(j.mine.status)),
      "relevance",
    ).slice(0, 5),
  };
}
