// Formats a date-only ("2026-12-10") or ISO timestamp string for display.
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Date(dateOnly ? `${value}T00:00:00Z` : value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: dateOnly ? "UTC" : "Asia/Kolkata",
  });
}

// Job areas ("tracks") stored on jobs and resumes.
export const TRACK_LABELS: Record<string, string> = {
  software: "Software",
  data: "Data",
  product: "Product",
  design: "Design",
  marketing: "Marketing",
};

const SOURCE_NAMES: Record<string, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  smartrecruiters: "SmartRecruiters",
  himalayas: "Himalayas",
  adzuna: "Adzuna",
  jobicy: "Jobicy",
  jsearch: "JSearch",
};

const AGGREGATORS = new Set(["himalayas", "adzuna", "jobicy"]);

// "greenhouse:stripe" -> "Company careers (Greenhouse)", "himalayas:india" -> "Himalayas",
// "jsearch:LinkedIn" -> "LinkedIn (via JSearch)".
export function sourceLabel(source: string): string {
  if (source === "demo_seed") return "Demo data";
  const [kind, ...rest] = source.split(":");
  const name = SOURCE_NAMES[kind];
  if (!name) return source;
  if (kind === "jsearch") return rest.join(":") && rest.join(":") !== "india" ? `${rest.join(":")} (via JSearch)` : name;
  return AGGREGATORS.has(kind) ? name : `Company careers (${name})`;
}

// Host of the application page, e.g. "jobs.lever.co".
export function linkHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}
