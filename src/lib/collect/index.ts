import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { SOURCES, type BoardSource } from "./sources";
import {
  DESCRIPTION_MAX,
  INDIA_RE,
  MAX_AGE_DAYS,
  TARGET_TRACKS,
  classifyTrack,
  cleanTitle,
  dedupeKey,
  fingerprints,
  htmlToText,
  isFresherRole,
  titleCouldBeFresherTech,
  toDate,
} from "./normalize";

export { classifyTrack, dedupeKey, isFresherRole, normalizeUrl } from "./normalize";

// Job collection: fetch public ATS boards -> normalize -> filter (India, tech/product
// tracks, fresher 0-1 yrs or internship) -> dedupe (url_fp, ct_fp) -> insert into `jobs` -> log a scrape_run.
// Runs with the service role; called by /api/refresh (cron) and refresh_jobs (MCP).

const FETCH_TIMEOUT_MS = 12_000;

type RawJob = {
  company: string;
  title: string;
  location: string | null;
  posted_date: string | null; // YYYY-MM-DD
  apply_link: string;
  description: string | null;
  india: boolean;
  level_hint?: string | null; // ATS experience level, e.g. SmartRecruiters "entry_level"
  aggregator?: boolean; // true when found via a job aggregator rather than the company's own ATS
};

export type JobInsert = {
  url_fp: string;
  ct_fp: string;
  company: string;
  title: string;
  location: string | null;
  posted_date: string | null;
  source: string;
  apply_link: string;
  description: string | null;
  track: string;
  is_direct_ats: boolean;
};

export type SourceReport = { source: string; fetched: number; kept: number; error?: string };

export type CollectionResult = {
  run_id: number | null;
  jobs_found: number;
  jobs_new: number;
  duplicates_removed: number;
  sources: SourceReport[];
};

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "CareerScoutCloud/1.0 (job aggregator)" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ------------------------------------------------------------------ fetchers

type GreenhouseJob = {
  title: string;
  absolute_url: string;
  location?: { name?: string };
  first_published?: string;
  updated_at?: string;
  content?: string;
};

async function fetchGreenhouse(src: BoardSource): Promise<RawJob[]> {
  const data = (await getJson(`https://boards-api.greenhouse.io/v1/boards/${src.board}/jobs?content=true`)) as {
    jobs?: GreenhouseJob[];
  };
  return (data.jobs ?? []).map((j) => {
    const location = j.location?.name?.trim() || null;
    return {
      company: src.company,
      title: j.title.trim(),
      location,
      posted_date: toDate(j.first_published ?? j.updated_at),
      apply_link: j.absolute_url,
      description: htmlToText(j.content),
      india: INDIA_RE.test(location ?? ""),
    };
  });
}

type LeverJob = {
  text: string;
  hostedUrl: string;
  createdAt?: number;
  country?: string;
  categories?: { location?: string; allLocations?: string[] };
  descriptionPlain?: string;
  additionalPlain?: string;
};

async function fetchLever(src: BoardSource): Promise<RawJob[]> {
  const data = (await getJson(`https://api.lever.co/v0/postings/${src.board}?mode=json`)) as LeverJob[];
  if (!Array.isArray(data)) throw new Error("unexpected response");
  return data.map((j) => {
    const location = j.categories?.location?.trim() || null;
    const desc = [j.descriptionPlain, j.additionalPlain].filter(Boolean).join("\n\n").trim();
    return {
      company: src.company,
      title: j.text.trim(),
      location,
      posted_date: toDate(j.createdAt),
      apply_link: j.hostedUrl,
      description: desc ? desc.slice(0, DESCRIPTION_MAX) : null,
      india: j.country === "IN" || INDIA_RE.test([location, ...(j.categories?.allLocations ?? [])].join(" ")),
    };
  });
}

type AshbyJob = {
  title: string;
  location?: string;
  isRemote?: boolean;
  isListed?: boolean;
  jobUrl: string;
  publishedAt?: string;
  descriptionPlain?: string;
  address?: { postalAddress?: { addressCountry?: string } };
  secondaryLocations?: { location?: string }[];
};

async function fetchAshby(src: BoardSource): Promise<RawJob[]> {
  const data = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${src.board}`)) as { jobs?: AshbyJob[] };
  return (data.jobs ?? [])
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const base = j.location?.trim() || null;
      const location = base && j.isRemote && !/remote/i.test(base) ? `${base} (Remote)` : base;
      const places = [j.location, j.address?.postalAddress?.addressCountry, ...(j.secondaryLocations ?? []).map((s) => s.location)].join(" ");
      return {
        company: src.company,
        title: j.title.trim(),
        location,
        posted_date: toDate(j.publishedAt),
        apply_link: j.jobUrl,
        description: j.descriptionPlain ? j.descriptionPlain.trim().slice(0, DESCRIPTION_MAX) : null,
        india: INDIA_RE.test(places),
      };
    });
}

type SrListItem = {
  id: string;
  name: string;
  releasedDate?: string;
  location?: { city?: string; region?: string; country?: string; remote?: boolean };
};
type SrDetail = {
  postingUrl?: string;
  applyUrl?: string;
  experienceLevel?: { id?: string };
  jobAd?: { sections?: Record<string, { text?: string } | undefined> };
};

const SR_MAX_POSTINGS = 1000;
const SR_DETAIL_CONCURRENCY = 8;

/** Run fn over items with at most `limit` in flight. Rejections become null. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(items.length).fill(null);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch {
        out[i] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// SmartRecruiters: list India postings (no descriptions), pre-filter by title, then
// fetch details only for plausible fresher tech/product roles.
async function fetchSmartRecruiters(src: BoardSource): Promise<RawJob[]> {
  const base = `https://api.smartrecruiters.com/v1/companies/${src.board}/postings`;
  const listed: SrListItem[] = [];
  for (let offset = 0; offset < SR_MAX_POSTINGS; offset += 100) {
    const page = (await getJson(`${base}?country=in&limit=100&offset=${offset}`)) as { content?: SrListItem[]; totalFound?: number };
    listed.push(...(page.content ?? []));
    if (!page.content?.length || offset + 100 >= (page.totalFound ?? 0)) break;
  }

  const candidates = listed.filter((p) => titleCouldBeFresherTech(cleanTitle(p.name)));
  const details = await mapLimit(candidates, SR_DETAIL_CONCURRENCY, (p) => getJson(`${base}/${p.id}`) as Promise<SrDetail>);

  const jobs: RawJob[] = [];
  candidates.forEach((p, i) => {
    const d = details[i];
    const link = d?.postingUrl ?? d?.applyUrl;
    if (!d || !link) return;
    const sections = Object.values(d.jobAd?.sections ?? {}).map((sec) => sec?.text ?? "").join("\n");
    const city = [p.location?.city, p.location?.region].filter(Boolean).join(", ");
    jobs.push({
      company: src.company,
      title: p.name.trim(),
      location: `${city ? `${city}, ` : ""}India${p.location?.remote ? " (Remote)" : ""}`,
      posted_date: toDate(p.releasedDate),
      apply_link: link,
      description: htmlToText(sections),
      india: true, // listed with country=in
      level_hint: d.experienceLevel?.id ?? null,
    });
  });
  return jobs;
}

// ------------------------------------------------------------------ aggregators

// Searches used for aggregators (fresher tech/product roles). Results still pass
// the same track + fresher filters below.
const AGGREGATOR_QUERIES = ["software", "developer", "engineer", "data", "product", "design", "intern"];

type HimalayasJob = {
  title: string;
  companyName: string;
  employmentType?: string;
  seniority?: string[];
  locationRestrictions?: string[];
  description?: string;
  pubDate?: number | string;
  applicationLink: string;
};

// Himalayas: free, key-less remote job API. We search roles open to candidates in India.
async function fetchHimalayas(): Promise<RawJob[]> {
  const pages = await mapLimit(
    AGGREGATOR_QUERIES.flatMap((q) => [1, 2].map((page) => ({ q, page }))),
    3,
    ({ q, page }) =>
      getJson(`https://himalayas.app/jobs/api/search?country=India&seniority=Entry-level&q=${encodeURIComponent(q)}&page=${page}`) as Promise<{
        jobs?: HimalayasJob[];
      }>,
  );
  if (pages.every((p) => p === null)) throw new Error("all searches failed");
  return pages.flatMap((p) => p?.jobs ?? []).map((j) => {
    const entryOnly = (j.seniority ?? []).length > 0 && (j.seniority ?? []).every((x) => x === "Entry-level");
    const where = (j.locationRestrictions ?? []).length ? (j.locationRestrictions ?? []).join(", ") : "Worldwide";
    return {
      company: j.companyName.trim(),
      title: j.title.trim(),
      location: `Remote (${where})`,
      posted_date: toDate(Number(j.pubDate) * 1000),
      apply_link: j.applicationLink,
      description: htmlToText(j.description),
      india: true, // searched with country=India
      level_hint: j.employmentType === "Intern" ? "internship" : entryOnly ? "entry_level" : null,
      aggregator: true,
    };
  });
}

type AdzunaJob = {
  title: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  redirect_url: string;
  created?: string;
  description?: string;
};

export const adzunaConfigured = () => Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);

// Adzuna: free developer API (app id + key from developer.adzuna.com) that
// aggregates Indian job boards. Skipped when the keys are not set.
async function fetchAdzuna(): Promise<RawJob[]> {
  const id = encodeURIComponent(process.env.ADZUNA_APP_ID ?? "");
  const key = encodeURIComponent(process.env.ADZUNA_APP_KEY ?? "");
  const searches = ["fresher software", "software intern", "graduate engineer trainee", "junior developer", "fresher data analyst", "product intern", "associate product manager"];
  const pages = await mapLimit(searches, 3, (what) =>
    getJson(
      `https://api.adzuna.com/v1/api/jobs/in/search/1?app_id=${id}&app_key=${key}&results_per_page=50&max_days_old=30&what=${encodeURIComponent(what)}`,
    ) as Promise<{ results?: AdzunaJob[] }>,
  );
  if (pages.every((p) => p === null)) throw new Error("all searches failed (check ADZUNA keys)");
  return pages.flatMap((p) => p?.results ?? []).map((j) => ({
    company: j.company?.display_name?.trim() || "Unknown company",
    title: htmlToText(j.title) ?? j.title,
    location: j.location?.display_name?.trim() || "India",
    posted_date: toDate(j.created),
    apply_link: j.redirect_url,
    description: htmlToText(j.description),
    india: true, // Adzuna India endpoint
    aggregator: true,
  }));
}

const FETCHERS = {
  greenhouse: fetchGreenhouse,
  lever: fetchLever,
  ashby: fetchAshby,
  smartrecruiters: fetchSmartRecruiters,
  himalayas: fetchHimalayas,
  adzuna: fetchAdzuna,
} as const;

// ------------------------------------------------------------------ pipeline

/** Fetch every source and return the filtered, batch-deduplicated jobs. */
export async function gatherJobs(allSources: BoardSource[] = SOURCES) {
  const sources = allSources.filter((s) => s.ats !== "adzuna" || adzunaConfigured());
  const results = await Promise.allSettled(sources.map((s) => FETCHERS[s.ats](s)));
  const cutoff = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const reports: SourceReport[] = [];
  const jobs: JobInsert[] = [];
  const seenUrl = new Set<string>();
  const seenCt = new Set<string>();

  results.forEach((r, i) => {
    const src = sources[i];
    const source = `${src.ats}:${src.board}`;
    if (r.status === "rejected") {
      reports.push({ source, fetched: 0, kept: 0, error: String(r.reason instanceof Error ? r.reason.message : r.reason).slice(0, 200) });
      return;
    }
    let kept = 0;
    for (const raw of r.value) {
      const title = cleanTitle(raw.title).slice(0, 300);
      const track = classifyTrack(title);
      if (!raw.india || !TARGET_TRACKS.has(track) || !/^https?:\/\//i.test(raw.apply_link)) continue;
      if (raw.posted_date && raw.posted_date < cutoff) continue;
      if (!isFresherRole(title, raw.description, raw.level_hint)) continue;
      const fp = fingerprints(raw.company, title, raw.location, raw.apply_link);
      if (seenUrl.has(fp.url_fp) || seenCt.has(fp.ct_fp)) continue;
      seenUrl.add(fp.url_fp);
      seenCt.add(fp.ct_fp);
      jobs.push({
        ...fp,
        company: raw.company,
        title,
        location: raw.location,
        posted_date: raw.posted_date,
        source,
        apply_link: raw.apply_link,
        description: raw.description,
        track,
        is_direct_ats: !raw.aggregator,
      });
      kept++;
    }
    reports.push({ source, fetched: r.value.length, kept });
  });

  return { jobs, reports };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Full collection run: gather, skip already-stored jobs, insert new ones, log the run. */
export async function collectJobs(): Promise<CollectionResult> {
  const db = createAdminClient();

  const { data: run, error: runError } = await db.from("scrape_runs").insert({}).select("id").single();
  if (runError) throw new Error(`could not start run: ${runError.message}`);

  const { jobs, reports } = await gatherJobs();

  // Drop jobs whose url_fp or ct_fp already exists.
  const existingUrl = new Set<string>();
  const existingCt = new Set<string>();
  for (const part of chunk(jobs, 100)) {
    const [byUrl, byCt] = await Promise.all([
      db.from("jobs").select("url_fp").in("url_fp", part.map((j) => j.url_fp)),
      db.from("jobs").select("ct_fp").in("ct_fp", part.map((j) => j.ct_fp)),
    ]);
    if (byUrl.error || byCt.error) throw new Error(`dedupe lookup failed: ${(byUrl.error ?? byCt.error)!.message}`);
    byUrl.data.forEach((r) => existingUrl.add(r.url_fp));
    byCt.data.forEach((r) => existingCt.add(r.ct_fp));
  }
  const fresh = jobs.filter((j) => !existingUrl.has(j.url_fp) && !existingCt.has(j.ct_fp));

  let inserted = 0;
  for (const part of chunk(fresh, 200)) {
    const { error, count } = await db.from("jobs").insert(part, { count: "exact" });
    if (!error) {
      inserted += count ?? part.length;
      continue;
    }
    // A concurrent run may have inserted some rows: fall back to row-by-row, skipping duplicates.
    for (const job of part) {
      const { error: rowError } = await db.from("jobs").insert(job);
      if (!rowError) inserted++;
      else if (rowError.code !== "23505") throw new Error(`insert failed: ${rowError.message}`);
    }
  }

  const duplicatesRemoved = await removeDuplicateJobs(db);

  const alerts = reports.filter((r) => r.error).map(({ source, error }) => ({ source, error }));
  await db
    .from("scrape_runs")
    .update({ finished_at: new Date().toISOString(), jobs_found: jobs.length, jobs_new: inserted, source_alerts: alerts })
    .eq("id", run.id);

  return { run_id: run.id, jobs_found: jobs.length, jobs_new: inserted, duplicates_removed: duplicatesRemoved, sources: reports };
}

type StoredJob = { id: string; company: string; title: string; is_direct_ats: boolean; first_seen: string };

/**
 * Delete duplicate listings already in the DB (same dedupeKey), keeping the best copy:
 * one a user is tracking, then the company's own ATS over an aggregator, then the oldest.
 * Jobs any user has scored or tracked are never deleted. Demo jobs are left alone.
 */
export async function removeDuplicateJobs(db: ReturnType<typeof createAdminClient>): Promise<number> {
  const stored: StoredJob[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("jobs")
      .select("id, company, title, is_direct_ats, first_seen")
      .neq("source", "demo_seed")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`duplicate scan failed: ${error.message}`);
    stored.push(...(data as StoredJob[]));
    if (data.length < 1000) break;
  }

  const groups = new Map<string, StoredJob[]>();
  for (const job of stored) {
    const key = dedupeKey(job.company, job.title);
    groups.set(key, [...(groups.get(key) ?? []), job]);
  }
  const dupGroups = [...groups.values()].filter((g) => g.length > 1);
  if (!dupGroups.length) return 0;

  const ids = dupGroups.flat().map((j) => j.id);
  const tracked = new Set<string>();
  for (const part of chunk(ids, 200)) {
    const { data, error } = await db.from("user_jobs").select("job_id").in("job_id", part);
    if (error) throw new Error(`duplicate scan failed: ${error.message}`);
    data.forEach((r) => tracked.add(r.job_id as string));
  }

  const rank = (j: StoredJob) => [tracked.has(j.id) ? 0 : 1, j.is_direct_ats ? 0 : 1, j.first_seen] as const;
  const toDelete: string[] = [];
  for (const group of dupGroups) {
    const [, ...rest] = [...group].sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      return ra[0] - rb[0] || ra[1] - rb[1] || ra[2].localeCompare(rb[2]);
    });
    toDelete.push(...rest.filter((j) => !tracked.has(j.id)).map((j) => j.id));
  }

  for (const part of chunk(toDelete, 200)) {
    const { error } = await db.from("jobs").delete().in("id", part);
    if (error) throw new Error(`duplicate delete failed: ${error.message}`);
  }
  return toDelete.length;
}
