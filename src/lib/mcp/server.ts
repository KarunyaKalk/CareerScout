import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { APPLICATION_STATUSES } from "@/lib/statuses";
import { collectJobs } from "@/lib/collect";

// Collection is shared across users, so refresh_jobs runs it at most this often.
const REFRESH_MIN_INTERVAL_MS = 30 * 60 * 1000;

// CareerScout MCP server. A fresh instance is created per HTTP request (stateless),
// bound to the user id resolved from the connector token. Tools NEVER accept a
// user_id argument: every query below is scoped with `.eq("user_id", userId)`.
// The service-role client is used because the MCP caller has no Supabase session;
// that makes the explicit user scoping here the security boundary.



const JOB_COLUMNS =
  "id, company, title, location, posted_date, source, apply_link, description, track, is_direct_ats, first_seen, closed_at";
const USER_JOB_COLUMNS = "job_id, score, fit_notes, cover_note, status, user_note, scored_at, updated_at";
const DESCRIPTION_LIMIT = 4000;

const INSTRUCTIONS = `CareerScout stores job listings for early-career job seekers in India. You (Claude) do all evaluation and writing; CareerScout only stores data.
Typical workflow:
1. get_profile to read the user's target roles, locations, skills, resume summary and uploaded resumes (ask the user and call save_profile if it is empty). When the user has several resumes, score each job against the best-fitting one and name it in fit_notes.
2. list_new_jobs to fetch jobs the user has not scored yet.
3. Score each job 1-10 for fit against the profile, write concise fit_notes (why / gaps) and optionally a short cover_note, then call submit_scores.
4. Use search_jobs and update_application to review shortlisted jobs and track applications.
Jobs with is_demo=true are fictional demo data: never present them as real openings. The user can edit everything you save.`;

type Json = Record<string, unknown>;

function ok(data: Json): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

function fail(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

// Strips characters with special meaning in PostgREST filter syntax.
function sanitizeSearch(input: string): string {
  return input.replace(/[%*,().:"'\\]/g, " ").replace(/\s+/g, " ").trim();
}

type JobRow = {
  id: string;
  company: string;
  title: string;
  location: string | null;
  posted_date: string | null;
  source: string;
  apply_link: string;
  description: string | null;
  track: string | null;
  is_direct_ats: boolean;
  first_seen: string;
  /** Set when the posting closed; the job is kept until the user confirms they applied. */
  closed_at: string | null;
};

function presentJob(job: JobRow, includeDescription = true) {
  const { description, ...rest } = job;
  return {
    ...rest,
    is_demo: job.source === "demo_seed",
    ...(includeDescription && {
      description:
        description && description.length > DESCRIPTION_LIMIT
          ? description.slice(0, DESCRIPTION_LIMIT) + "…"
          : description,
    }),
  };
}

const stringList = (max: number, itemMax = 100) =>
  z.array(z.string().trim().min(1).max(itemMax)).max(max);

export function createMcpServer(userId: string) {
  const db = createAdminClient();
  const server = new McpServer(
    { name: "careerscout-cloud", version: "0.1.0" },
    { instructions: INSTRUCTIONS },
  );

  const run = async (label: string, fn: () => Promise<CallToolResult>) => {
    try {
      return await fn();
    } catch (err) {
      // Log only the tool name and error message; never tokens or user content.
      console.error(`[mcp] ${label} failed:`, err instanceof Error ? err.message : "unknown error");
      return fail(`${label} failed due to a server error. Please try again.`);
    }
  };

  // Never put a user-sized list of ids into one request: PostgREST filters travel in the
  // URL, and a few hundred UUIDs make it too long. These helpers page or chunk instead.
  type IdPage = PromiseLike<{ data: { id: string }[] | null; error: { message: string } | null }>;
  const PAGE = 1000;

  /** Walks job ids page by page (newest first) and keeps the first `limit` that pass `keep`. */
  async function pickJobIds(page: (from: number, to: number) => IdPage, keep: (id: string) => boolean, limit: number) {
    const ids: string[] = [];
    let total = 0;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await page(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const { id } of data ?? []) {
        if (!keep(id)) continue;
        total++;
        if (ids.length < limit) ids.push(id);
      }
      if ((data ?? []).length < PAGE) break;
    }
    return { ids, total };
  }

  /** Ids of every job this user has scored (paged: Supabase returns at most 1000 rows per request). */
  async function scoredJobIds(): Promise<Set<string>> {
    const ids = new Set<string>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from("user_jobs")
        .select("job_id")
        .eq("user_id", userId)
        .not("scored_at", "is", null)
        .order("job_id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const r of data ?? []) ids.add(r.job_id as string);
      if ((data ?? []).length < PAGE) return ids;
    }
  }

  /** Full job rows for these ids (≤ 50), in the same order. */
  async function jobsByIds(ids: string[]): Promise<JobRow[]> {
    if (ids.length === 0) return [];
    const { data, error } = await db.from("jobs").select(JOB_COLUMNS).in("id", ids);
    if (error) throw new Error(error.message);
    const byId = new Map((data as JobRow[]).map((j) => [j.id, j]));
    return ids.map((id) => byId.get(id)).filter((j): j is JobRow => Boolean(j));
  }

  async function existingJobIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const { data, error } = await db.from("jobs").select("id").in("id", ids);
    if (error) throw new Error(error.message);
    return new Set((data ?? []).map((r) => r.id as string));
  }

  // ---------------------------------------------------------------- get_profile
  server.registerTool(
    "get_profile",
    {
      title: "Get profile",
      description:
        "Get the signed-in user's job-search profile: target roles, preferred locations, graduation year, skills, resume summary and up to 3 uploaded resumes (full text plus detected skills and job areas). Call this first so you can evaluate jobs against it.",
      annotations: { readOnlyHint: true },
    },
    () =>
      run("get_profile", async () => {
        const { data, error } = await db
          .from("profiles")
          .select("target_roles, locations, grad_year, skills, resume_summary, updated_at")
          .eq("user_id", userId)
          .maybeSingle();
        if (error) throw new Error(error.message);
        const { data: resumes, error: resumeError } = await db
          .from("resumes")
          .select("id, file_name, skills, tracks, content, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: true });
        if (resumeError) throw new Error(resumeError.message);
        const profile = data ?? {
          target_roles: [],
          locations: [],
          grad_year: null,
          skills: [],
          resume_summary: null,
          updated_at: null,
        };
        const missing = [
          !profile.target_roles?.length && "target_roles",
          !profile.locations?.length && "locations",
          !profile.skills?.length && "skills",
          !profile.resume_summary && !resumes?.length && "resume_summary",
        ].filter(Boolean);
        return ok({
          profile,
          resumes: (resumes ?? []).map(({ content, ...r }) => ({ ...r, text: content })),
          missing_fields: missing,
          is_complete: missing.length === 0,
        });
      }),
  );

  // --------------------------------------------------------------- save_profile
  server.registerTool(
    "save_profile",
    {
      title: "Save profile",
      description:
        "Create or update the user's profile. Only the fields you pass are changed; omitted fields keep their current values. Pass arrays in full (they replace the stored list). Confirm changes with the user before saving.",
      inputSchema: {
        target_roles: stringList(20).optional().describe("Job titles the user is targeting, e.g. ['Software Engineer', 'Data Analyst']"),
        locations: stringList(20).optional().describe("Preferred cities or 'Remote', e.g. ['Bengaluru', 'Remote']"),
        grad_year: z.number().int().min(2000).max(2100).nullable().optional().describe("Graduation year, or null to clear"),
        skills: stringList(100).optional().describe("Skills, e.g. ['Python', 'SQL', 'React']"),
        resume_summary: z.string().max(20000).nullable().optional().describe("Plain-text resume summary, or null to clear"),
      },
      annotations: { idempotentHint: true },
    },
    (args) =>
      run("save_profile", async () => {
        const updates = Object.fromEntries(
          Object.entries(args).filter(([, v]) => v !== undefined),
        );
        if (Object.keys(updates).length === 0) return fail("Pass at least one field to update.");
        const { data, error } = await db
          .from("profiles")
          .upsert({ user_id: userId, ...updates }, { onConflict: "user_id" })
          .select("target_roles, locations, grad_year, skills, resume_summary, updated_at")
          .single();
        if (error) throw new Error(error.message);
        return ok({ saved: true, updated_fields: Object.keys(updates), profile: data });
      }),
  );

  // -------------------------------------------------------------- list_new_jobs
  server.registerTool(
    "list_new_jobs",
    {
      title: "List new jobs",
      description:
        "List open jobs the user has not scored yet, newest first (postings that have closed are left out). Evaluate each against the profile and save results with submit_scores. Jobs with is_demo=true are fictional demo listings.",
      inputSchema: {
        limit: z.number().int().min(1).max(50).default(20).describe("Max jobs to return (1-50)"),
        track: z.string().trim().max(50).optional().describe("Optional job area filter: 'software', 'data', 'product', 'design' or 'marketing'"),
      },
      annotations: { readOnlyHint: true },
    },
    ({ limit, track }) =>
      run("list_new_jobs", async () => {
        const scoredIds = await scoredJobIds();

        const { ids, total } = await pickJobIds(
          (from, to) => {
            let q = db
              .from("jobs")
              .select("id")
              .is("closed_at", null)
              .order("first_seen", { ascending: false })
              .order("id")
              .range(from, to);
            if (track) q = q.eq("track", track);
            return q;
          },
          (id) => !scoredIds.has(id),
          limit,
        );
        const jobs = (await jobsByIds(ids)).map((j) => presentJob(j));
        return ok({ jobs, returned: jobs.length, total_unscored: total });
      }),
  );

  // -------------------------------------------------------------- submit_scores
  server.registerTool(
    "submit_scores",
    {
      title: "Submit scores",
      description:
        "Save your evaluation of one or more jobs for the user: a fit score from 1 (poor) to 10 (excellent), fit_notes explaining the score and gaps, and an optional short cover_note. Re-submitting a job overwrites its score and notes but keeps the application status and the user's own note. The user can edit everything afterwards.",
      inputSchema: {
        scores: z
          .array(
            z.object({
              job_id: z.uuid().describe("Job id from list_new_jobs or search_jobs"),
              score: z.number().int().min(1).max(10).describe("Fit score 1-10"),
              fit_notes: z.string().trim().min(1).max(10000).describe("Why this score: strengths, gaps, risks"),
              cover_note: z.string().trim().max(10000).optional().describe("Optional short tailored cover note"),
            }),
          )
          .min(1)
          .max(50),
      },
    },
    ({ scores }) =>
      run("submit_scores", async () => {
        const ids = [...new Set(scores.map((s) => s.job_id))];
        if (ids.length !== scores.length) return fail("Each job_id may appear only once per call.");

        const known = await existingJobIds(ids);
        const accepted = scores.filter((s) => known.has(s.job_id));
        const rejected = scores.filter((s) => !known.has(s.job_id)).map((s) => s.job_id);

        const scoredAt = new Date().toISOString();
        // Upsert rows with and without cover_note separately so an omitted
        // cover_note never wipes an existing one.
        const withCover = accepted.filter((s) => s.cover_note !== undefined);
        const withoutCover = accepted.filter((s) => s.cover_note === undefined);
        for (const batch of [withCover, withoutCover]) {
          if (!batch.length) continue;
          const { error } = await db.from("user_jobs").upsert(
            batch.map((s) => ({
              user_id: userId,
              job_id: s.job_id,
              score: s.score,
              fit_notes: s.fit_notes,
              ...(s.cover_note !== undefined && { cover_note: s.cover_note }),
              scored_at: scoredAt,
            })),
            { onConflict: "user_id,job_id" },
          );
          if (error) throw new Error(error.message);
        }

        return ok({
          saved: accepted.length,
          rejected_unknown_job_ids: rejected,
          message: rejected.length
            ? "Some job ids were not found and were skipped."
            : "All scores saved. The user can review and edit them in CareerScout.",
        });
      }),
  );

  // ---------------------------------------------------------------- search_jobs
  server.registerTool(
    "search_jobs",
    {
      title: "Search jobs",
      description:
        "Search stored jobs with the user's own score, notes and application status attached. Filter by text (title/company/description), location, track, application status, minimum score or whether the job is scored.",
      inputSchema: {
        query: z.string().trim().max(100).optional().describe("Text to match in title, company or description"),
        location: z.string().trim().max(100).optional().describe("Location substring, e.g. 'Bengaluru' or 'Remote'"),
        track: z.string().trim().max(50).optional(),
        status: z.enum(APPLICATION_STATUSES).optional().describe("Only jobs with this application status"),
        min_score: z.number().int().min(1).max(10).optional().describe("Only jobs the user's Claude scored at least this high"),
        scored: z.boolean().optional().describe("true = only scored jobs, false = only unscored jobs"),
        include_description: z.boolean().default(false),
        limit: z.number().int().min(1).max(50).default(20),
      },
      annotations: { readOnlyHint: true },
    },
    (args) =>
      run("search_jobs", async () => {
        // 1. The user's own rows (scores/notes/status), filtered if requested.
        let ujQuery = db.from("user_jobs").select(USER_JOB_COLUMNS).eq("user_id", userId);
        if (args.status) ujQuery = ujQuery.eq("status", args.status);
        if (args.min_score) ujQuery = ujQuery.gte("score", args.min_score);
        const { data: userRows, error: ujError } = await ujQuery.limit(1000);
        if (ujError) throw new Error(ujError.message);
        const byJob = new Map((userRows ?? []).map((r) => [r.job_id as string, r]));

        const restrictToUserRows = Boolean(args.status || args.min_score || args.scored === true);

        // 2. Matching jobs (text/location/track filters).
        const loc = args.location ? sanitizeSearch(args.location) : "";
        const text = args.query ? sanitizeSearch(args.query) : "";
        const idQuery = () => db.from("jobs").select("id, first_seen");
        const withFilters = (q: ReturnType<typeof idQuery>) => {
          if (args.track) q = q.eq("track", args.track);
          if (loc) q = q.ilike("location", `%${loc}%`);
          if (text) q = q.or(`title.ilike.%${text}%,company.ilike.%${text}%,description.ilike.%${text}%`);
          return q;
        };

        let data: JobRow[];
        if (restrictToUserRows) {
          const ids = (userRows ?? [])
            .filter((r) => args.scored !== true || r.scored_at)
            .map((r) => r.job_id as string);
          if (!ids.length) return ok({ jobs: [], returned: 0 });
          // Up to 1000 ids: query them in chunks, then take the newest matches.
          const parts = await Promise.all(
            Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
              withFilters(idQuery()).in("id", ids.slice(i * 100, i * 100 + 100)),
            ),
          );
          const found: { id: string; first_seen: string }[] = [];
          for (const part of parts) {
            if (part.error) throw new Error(part.error.message);
            found.push(...((part.data ?? []) as { id: string; first_seen: string }[]));
          }
          found.sort((a, b) => b.first_seen.localeCompare(a.first_seen));
          data = await jobsByIds(found.slice(0, args.limit).map((r) => r.id));
        } else if (args.scored === false) {
          const scoredSet = await scoredJobIds();
          const { ids } = await pickJobIds(
            (from, to) =>
              withFilters(idQuery()).order("first_seen", { ascending: false }).order("id").range(from, to),
            (id) => !scoredSet.has(id),
            args.limit,
          );
          data = await jobsByIds(ids);
        } else {
          const res = await withFilters(idQuery()).order("first_seen", { ascending: false }).limit(args.limit);
          if (res.error) throw new Error(res.error.message);
          data = await jobsByIds((res.data ?? []).map((r) => r.id as string));
        }

        const jobs = (data ?? []).map((j) => {
          const mine = byJob.get((j as JobRow).id);
          return {
            ...presentJob(j as JobRow, args.include_description),
            my: mine
              ? {
                  score: mine.score,
                  fit_notes: mine.fit_notes,
                  cover_note: mine.cover_note,
                  status: mine.status,
                  user_note: mine.user_note,
                  scored_at: mine.scored_at,
                }
              : null,
          };
        });
        return ok({ jobs, returned: jobs.length });
      }),
  );

  // --------------------------------------------------------- update_application
  server.registerTool(
    "update_application",
    {
      title: "Update application",
      description:
        "Update the user's tracking for one job: application status, the user's personal note, or revise the fit score, fit notes or cover note. Only fields you pass are changed. Statuses: new, shortlisted, applied, interview, offer, rejected, archived.",
      inputSchema: {
        job_id: z.uuid(),
        status: z.enum(APPLICATION_STATUSES).optional(),
        user_note: z.string().max(10000).nullable().optional().describe("User's personal note (null to clear)"),
        score: z.number().int().min(1).max(10).optional(),
        fit_notes: z.string().max(10000).nullable().optional(),
        cover_note: z.string().max(10000).nullable().optional(),
      },
    },
    ({ job_id, ...fields }) =>
      run("update_application", async () => {
        const updates: Json = Object.fromEntries(
          Object.entries(fields).filter(([, v]) => v !== undefined),
        );
        if (Object.keys(updates).length === 0) return fail("Pass at least one field to update.");
        if ((await existingJobIds([job_id])).size === 0) return fail(`Job ${job_id} not found.`);
        if (updates.score !== undefined) updates.scored_at = new Date().toISOString();

        const { data, error } = await db
          .from("user_jobs")
          .upsert({ user_id: userId, job_id, ...updates }, { onConflict: "user_id,job_id" })
          .select(USER_JOB_COLUMNS)
          .single();
        if (error) throw new Error(error.message);
        return ok({ updated: true, application: data });
      }),
  );

  // --------------------------------------------------------------- refresh_jobs
  server.registerTool(
    "refresh_jobs",
    {
      title: "Refresh jobs",
      description:
        "Collect the latest jobs from company career pages (public ATS boards) into CareerScout, then report how many jobs are stored and how many are still unscored for this user. Collection is shared and runs at most once every 30 minutes; if it ran recently this only reports status. Use list_new_jobs afterwards to fetch unscored jobs.",
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: true },
    },
    () =>
      run("refresh_jobs", async () => {
        const { data: lastRun, error: runError } = await db
          .from("scrape_runs")
          .select("started_at, finished_at, jobs_found, jobs_new")
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (runError) throw new Error("status query failed");

        let collection: Json;
        const lastStarted = lastRun ? new Date(lastRun.started_at as string).getTime() : 0;
        if (Date.now() - lastStarted >= REFRESH_MIN_INTERVAL_MS) {
          const result = await collectJobs();
          collection = { ran_now: true, jobs_found: result.jobs_found, jobs_new: result.jobs_new };
        } else {
          collection = { ran_now: false, reason: "Collected less than 30 minutes ago.", last_run: lastRun };
        }

        // Unscored = open jobs minus the open jobs this user scored (list_new_jobs skips closed jobs).
        const [jobsRes, openRes, scoredRes] = await Promise.all([
          db.from("jobs").select("id", { count: "exact", head: true }),
          db.from("jobs").select("id", { count: "exact", head: true }).is("closed_at", null),
          db
            .from("user_jobs")
            .select("job_id, jobs!inner(closed_at)", { count: "exact", head: true })
            .eq("user_id", userId)
            .not("scored_at", "is", null)
            .is("jobs.closed_at", null),
        ]);
        if (jobsRes.error || openRes.error || scoredRes.error) throw new Error("status query failed");
        return ok({
          collection,
          total_jobs: jobsRes.count ?? 0,
          open_jobs: openRes.count ?? 0,
          unscored_for_you: Math.max(0, (openRes.count ?? 0) - (scoredRes.count ?? 0)),
        });
      }),
  );

  return server;
}
