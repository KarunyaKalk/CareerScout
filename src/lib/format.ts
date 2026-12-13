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

const SOURCE_NAMES: Record<string, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  smartrecruiters: "SmartRecruiters",
  himalayas: "Himalayas",
  adzuna: "Adzuna",
};

// "greenhouse:stripe" -> "Company careers (Greenhouse)", "himalayas:india" -> "Himalayas".
export function sourceLabel(source: string): string {
  if (source === "demo_seed") return "Demo data";
  const [kind] = source.split(":");
  const name = SOURCE_NAMES[kind];
  if (!name) return source;
  return kind === "himalayas" || kind === "adzuna" ? name : `Company careers (${name})`;
}

// Host of the application page, e.g. "jobs.lever.co".
export function linkHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}
