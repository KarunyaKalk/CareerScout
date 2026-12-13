// Pure helpers for job collection: filtering, classification, normalization and
// fingerprints. No I/O and no server-only imports, so they are unit-testable
// (see src/lib/collect/normalize.test.ts, run with `npm test`).
import { createHash } from "node:crypto";

export const DESCRIPTION_MAX = 8000;

export const INDIA_RE =
  /\b(india|bengaluru|bangalore|mumbai|pune|hyderabad|gurgaon|gurugram|delhi|new delhi|ncr|noida|chennai|kolkata|ahmedabad|jaipur|kochi|coimbatore|indore|chandigarh)\b/i;

// Only these tracks are collected: tech and product roles.
export const TARGET_TRACKS = new Set(["software", "data", "product", "design"]);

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
  s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e]).replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));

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
