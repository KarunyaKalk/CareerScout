// Pure helpers for job collection: filtering, classification, normalization and
// fingerprints. No I/O and no server-only imports, so they are unit-testable
// (see src/lib/collect/normalize.test.ts, run with `npm test`).
import { createHash } from "node:crypto";

export const DESCRIPTION_MAX = 8000;

export const INDIA_RE =
  /\b(india|bengaluru|bangalore|mumbai|pune|hyderabad|gurgaon|gurugram|delhi|new delhi|ncr|noida|chennai|kolkata|ahmedabad|jaipur|kochi|coimbatore|indore|chandigarh)\b/i;

// Only these tracks are collected: tech, product and marketing roles.
export const TARGET_TRACKS = new Set(["software", "data", "product", "design", "marketing"]);

// Titles that are explicitly for students / new graduates: always kept.
const FRESHER_TITLE_RE =
  /\b(intern(ship)?s?|trainee|graduate|grad|fresher|campus|apprentice|entry[- ]level|new[- ]grad)\b/i;

// Titles above fresher level ("Associate Product Manager" is allowed).
const SENIOR_RE =
  /\b(senior|sr\.?|staff|principal|lead|director|head|vp|vice president|chief|architect|avp|ii|iii|iv|expert|specialist)\b|(?<!associate (product )?)\bmanager\b|\b(engineer|sde|developer|analyst|scientist)\s*[-,]?\s*[2-9]\b/i;

// "2+ years", "0-1 yrs", "1 to 3 years" mentioned near the word "experience".
const YEARS_RE = /(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?(?:years?|yrs?)\b/gi;
const FRESHER_TEXT_RE = /\b(freshers?|new grad(uate)?s?|recent graduates?|final[- ]year students?|0\s*(?:-|–|to)\s*1\s*(?:years?|yrs?))\b/i;
const MAX_FRESHER_YEARS = 1;

// Postings older than this are treated as stale and skipped.
export const MAX_AGE_DAYS = 180;

// Order matters: first match wins (e.g. "Data Engineer" -> data, "UI Test Engineer" -> software).
const TRACKS: [string, RegExp][] = [
  // Marketing (checked first so "Brand Marketing" / "Product Marketing" land here). Sales-led
  // titles ("Sales & Marketing", "Business Development") stay out: they are usually sales jobs.
  ["marketing", /^(?!.*\b(sales|commission|telecall\w*|business development|bde|annotat\w*|data entry)\b).*\b(marketing|marketer|seo|sem|social media|digital media|content (writ\w*|strateg\w*|creat\w*|market\w*)|copywrit\w*|brand (market\w*|strateg\w*)|campaigns?|performance market\w*|email market\w*|community manag\w*|public relations|communications? (intern|associate|executive))\b/i],
  // Out of scope for a B.Tech CSE fresher feed: data-labelling gigs, data entry,
  // non-UX visual design and non-software engineering.
  ["other", /\b(annotat\w*|raters?|contributors?|data entry|transcri\w*|collectors?|ai trainer|data training|ai data quality|document review|inspection|qc analyst|reviewer|clerk|phd|language (expert|specialist)|data collection|cad|graphic|motion|video|brand|illustrat\w*|vehicles?)\b/i],
  // Non-software engineering (manufacturing, plant, project roles) is out of scope.
  ["other", /\b(project (planning|management|co-?ordination)|change management|manufacturing|production|mechanical|electrical|civil|plant|procurement|supply chain)\b/i],
  ["business", /\b(sales|account\w*|go-to-market|gtm|recruit\w*|talent|people|hr|legal|counsel|audit|tax|finance|marketing|content|writer|commission)\b/i],
  ["product", /\b(product manag\w*|apm|product owner|product analyst|program manager)\b/i],
  ["data", /\b(data|analyst|analytics|machine learning|deep learning|ml|ai|scientist|bi)\b/i],
  ["software", /\b(engineer\w*|developer|sde|swe|software|backend|frontend|full[- ]?stack|devops|sre|qa|test|security|mobile|android|ios|programmer)\b/i],
  ["design", /\b(design\w*|ux|ui|figma)\b/i],
  ["business", /\b(business|operations|ops|customer|success|support|growth|partnership\w*|consultant|assistant|surveillance|compliance|risk)\b/i],
];

export function classifyTrack(title: string): string {
  for (const [track, re] of TRACKS) if (re.test(title)) return track;
  return "other";
}

/** Clean ATS title noise, e.g. Bosch's "IN_RBIN_Sr Engineer" -> "IN RBIN Sr Engineer". */
export function cleanTitle(title: string): string {
  return title
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^IN (RB\w+ |Bosch Rexroth India )?/, "") // Bosch internal region prefixes
    .trim();
}

/** Smallest "N years" figure mentioned near "experience", or null if none. */
export function minYearsRequired(text: string | null): number | null {
  if (!text) return null;
  let min: number | null = null;
  for (const m of text.matchAll(YEARS_RE)) {
    const ctx = text.slice(Math.max(0, m.index - 80), m.index + m[0].length + 80).toLowerCase();
    if (!ctx.includes("exp")) continue;
    const n = Number(m[1]);
    if (n <= 15 && (min === null || n < min)) min = n;
  }
  return min;
}

/** Cheap title-only pre-check (used before fetching per-job details). */
export function titleCouldBeFresherTech(title: string): boolean {
  if (!TARGET_TRACKS.has(classifyTrack(title))) return false;
  return FRESHER_TITLE_RE.test(title) || !SENIOR_RE.test(title);
}

/**
 * Fresher (0-1 yrs) or internship role? Internship/graduate titles always qualify;
 * otherwise the title must not be senior and the description must ask for <= 1 year
 * (or say "freshers"), or the ATS must mark it entry level.
 */
export function isFresherRole(title: string, description: string | null, levelHint?: string | null): boolean {
  if (FRESHER_TITLE_RE.test(title)) return true;
  if (SENIOR_RE.test(title)) return false;
  const years = minYearsRequired(description);
  if (years !== null) return years <= MAX_FRESHER_YEARS;
  if (description && FRESHER_TEXT_RE.test(description)) return true;
  return levelHint === "entry_level" || levelHint === "internship";
}

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

// Query params that only track the visit; others (e.g. Stripe's ?gh_jid=123) identify the job.
const TRACKING_PARAM_RE = /^(utm_\w+|ref|referrer|source|src|gh_src|lever-source|lever-origin|trk|fbclid|gclid)$/i;

export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    const params = [...u.searchParams.entries()]
      .filter(([k]) => !TRACKING_PARAM_RE.test(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const query = params.length ? `?${new URLSearchParams(params).toString()}` : "";
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${query}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

// (Demo seed rows use an older ct_fp formula; the duplicate sweep below normalizes both.)
const COMPANY_NOISE = /\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|co|technologies|technology|tech|solutions|services|software|systems|group|labs?|india)\b/g;
const TITLE_NOISE = /\b(remote|india|hybrid|on ?site|wfh|work from home|full ?time|immediate joiner|urgent(ly)?|hiring)\b/g;
const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ");

/** Location- and source-independent identity of a role: normalized company | normalized title. */
export function dedupeKey(company: string, title: string): string {
  const c = words(company).replace(COMPANY_NOISE, " ").split(/\s+/).filter(Boolean).join(" ");
  const t = words(title).replace(TITLE_NOISE, " ").split(/\s+/).filter(Boolean).join(" ");
  return `${c || words(company).trim()}|${t || words(title).trim()}`;
}

// url_fp: same apply link. ct_fp: same company + role, whatever the city or source
// (unique in the DB, so a re-posted or cross-listed role is never stored twice).
export function fingerprints(company: string, title: string, _location: string | null, applyLink: string) {
  return {
    url_fp: sha256(normalizeUrl(applyLink)),
    ct_fp: sha256(dedupeKey(company, title)),
  };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
const decodeEntities = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e]).replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)));

export function htmlToText(html: string | null | undefined): string | null {
  if (!html) return null;
  const text = decodeEntities(
    decodeEntities(html) // Greenhouse double-encodes its HTML
      .replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, "\n")
      .replace(/<li[^>]*>/gi, "- ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  return text ? text.slice(0, DESCRIPTION_MAX) : null;
}

export const toDate = (v: string | number | null | undefined): string | null => {
  if (v == null || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

// ------------------------------------------------------------ aggregator mappers
// Pure response -> RawJob mappers for aggregators (unit-tested with sample payloads).

export type RawJob = {
  company: string;
  title: string;
  location: string | null;
  posted_date: string | null; // YYYY-MM-DD
  apply_link: string;
  description: string | null;
  india: boolean;
  level_hint?: string | null; // ATS experience level, e.g. SmartRecruiters "entry_level"
  aggregator?: boolean; // true when found via a job aggregator rather than the company's own ATS
  source?: string; // overrides the "<ats>:<board>" source, e.g. "jsearch:LinkedIn"
};

export type JobicyJob = {
  url?: string;
  jobTitle?: string;
  companyName?: string;
  jobGeo?: string;
  jobLevel?: string;
  jobType?: string | string[];
  jobDescription?: string;
  pubDate?: string;
};

// Regions that still include India when a posting says e.g. "APAC, EMEA, USA".
const WIDE_REGIONS = new Set(["apac", "asia", "emea", "latam", "usa", "us", "canada", "europe", "uk", "anywhere", "worldwide", "global"]);

/** Is a Jobicy-style geo list ("APAC,  EMEA") open to candidates in India? */
export function geoIncludesIndia(geo: string | null | undefined): boolean {
  const parts = (geo ?? "").split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (parts.some((p) => p === "india" || p === "anywhere" || p === "worldwide")) return true;
  // "APAC" alone or with other wide regions; "APAC, Singapore" means Singapore only.
  return parts.includes("apac") && parts.every((p) => WIDE_REGIONS.has(p));
}

export function mapJobicy(j: JobicyJob): RawJob | null {
  const title = decodeEntities(j.jobTitle ?? "").trim();
  const company = decodeEntities(j.companyName ?? "").trim();
  if (!j.url || !title || !company) return null; // no company -> can't dedupe or judge the employer
  const types = Array.isArray(j.jobType) ? j.jobType.join(" ") : (j.jobType ?? "");
  return {
    company,
    title,
    location: `Remote (${j.jobGeo?.replace(/\s*,\s*/g, ", ").trim() || "Worldwide"})`,
    posted_date: toDate(j.pubDate),
    apply_link: j.url,
    description: htmlToText(j.jobDescription),
    india: geoIncludesIndia(j.jobGeo),
    level_hint: /intern/i.test(types) ? "internship" : /entry|junior/i.test(j.jobLevel ?? "") ? "entry_level" : null,
    aggregator: true,
  };
}

export type JSearchJob = {
  employer_name?: string | null;
  job_title?: string | null;
  job_publisher?: string | null;
  job_apply_link?: string | null;
  job_description?: string | null;
  job_location?: string | null;
  job_city?: string | null;
  job_state?: string | null;
  job_country?: string | null;
  job_is_remote?: boolean | null;
  job_posted_at_datetime_utc?: string | null;
  job_posted_at_timestamp?: number | null;
  job_employment_type?: string | null;
  job_required_experience?: { no_experience_required?: boolean | null; required_experience_in_months?: number | null } | null;
  apply_options?: { publisher?: string | null; apply_link?: string | null; is_direct?: boolean | null }[] | null;
};

/** Short, safe source suffix from a publisher name: "LinkedIn" -> "LinkedIn", "Naukri.com" -> "Naukri.com". */
export function publisherSlug(publisher: string | null | undefined): string {
  return (publisher ?? "").replace(/[^A-Za-z0-9 .&-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 40) || "Web";
}

// JSearch (Google for Jobs data: LinkedIn, Indeed, Naukri, Glassdoor, company sites...).
export function mapJSearch(j: JSearchJob): RawJob | null {
  const title = j.job_title?.trim();
  const direct = j.apply_options?.find((o) => o?.is_direct && o.apply_link)?.apply_link;
  const link = direct || j.job_apply_link || j.apply_options?.find((o) => o?.apply_link)?.apply_link;
  const company = j.employer_name?.trim();
  if (!title || !link || !company) return null; // no company -> can't dedupe or judge the employer
  const place = j.job_location?.trim() || [j.job_city, j.job_state].filter(Boolean).join(", ") || "India";
  const location = j.job_is_remote && !/remote/i.test(place) ? `${place} (Remote)` : place;
  const months = j.job_required_experience?.required_experience_in_months;
  const posted = j.job_posted_at_datetime_utc ?? (j.job_posted_at_timestamp ? j.job_posted_at_timestamp * 1000 : null);
  return {
    company,
    title,
    location,
    posted_date: toDate(posted),
    apply_link: link,
    description: j.job_description ? j.job_description.trim().slice(0, DESCRIPTION_MAX) : null,
    india: j.job_country === "IN" || INDIA_RE.test(place),
    level_hint: /intern/i.test(j.job_employment_type ?? "")
      ? "internship"
      : j.job_required_experience?.no_experience_required || (months != null && months <= 12)
        ? "entry_level"
        : null,
    aggregator: true,
    source: `jsearch:${publisherSlug(j.job_publisher)}`,
  };
}

// ------------------------------------------------------------------ trust filter

const PAID_SIGNAL =
  /\b(registration|training|enrol?ment|security|joining|course|program(?:me)?)\s+(fee|fees|charges?|deposit)\b|\b(pay|paying|deposit)\s+(a\s+|the\s+)?(fee|fees|amount)\b|\bfees?\s+(of|is|are)\s+(rs\.?|₹|inr)/i;
const TECH_TITLE = /engineer|developer|software|programmer|sde\b|full[\s-]?stack|front[\s-]?end|data (scien|analy)|machine learning|\bml\b|\bai\b|product/i;

/**
 * Why a listing should not be shown, or null if it looks trustworthy. Catches
 * postings that ask candidates to pay (paid "internships" / training schemes) and
 * clerical roles whose titles slip past the track filter (e.g. "Intern - Backend ops"
 * that is really banking data entry).
 */
export function trustIssue(title: string, description: string | null | undefined): string | null {
  const text = `${title}\n${description ?? ""}`;
  // "no registration fee" / "we never ask for any fees" are reassurances, not requests.
  const withoutDenials = text.replace(
    /\b(no|zero|without|nor|never (ask|charge)s?( for)?( any)?|do(es)? not (ask|charge)( for)?( any)?)\s+(\w+\s+)?(fee|fees|charges?|deposit|amount)\b/gi,
    "",
  );
  if (PAID_SIGNAL.test(withoutDenials)) return "asks candidates to pay";
  if (/\bdata[\s-]entry\b|\bback[\s-]?office\b|\bbanking operations\b/i.test(text) && !/engineer|developer|software|programmer/i.test(title))
    return "clerical role, not tech";
  if (/\b(ops|operations)\b/i.test(title) && !TECH_TITLE.test(title.replace(/\bbackend\b/i, "")) && !/marketing/i.test(title))
    return "operations role, not tech";
  // Common in fresher "marketing internships": pay only on commission, MLM, door-to-door selling.
  if (/\bcommission[\s-]*(based|only)\b|\bonly (on )?commission\b|\bnetwork marketing\b|\bmulti[\s-]?level marketing\b|\bmlm\b|\bdoor[\s-]to[\s-]door\b|\btele[\s-]?call\w*/i.test(text))
    return "commission-only / MLM selling";
  return null;
}

// ------------------------------------------------------------------ schedule

/**
 * Collections run every 2 hours, but the free JSearch plan allows 200 requests/month,
 * so JSearch is only called in the runs that start in JSEARCH_HOURS_UTC (3/day ≈ 93/month,
 * leaving room for manual refreshes in those hours).
 */
export function jsearchDue(now: number): boolean {
  const h = new Date(now).getUTCHours();
  return JSEARCH_HOURS_UTC.includes(h);
}

/** JSearch runs at 02, 08 and 14 UTC = 7:30 AM, 1:30 PM and 7:30 PM IST (3/day ≈ 93 of 200 free requests/month). */
export const JSEARCH_HOURS_UTC = [2, 8, 14];

/** Counts JSearch runs (3 a day) so the query rotation steps through every query in turn. */
export function jsearchRunIndex(now: number): number {
  const h = new Date(now).getUTCHours();
  const slot = h < 8 ? 0 : h < 14 ? 1 : 2;
  return Math.floor(now / 86_400_000) * 3 + slot;
}
