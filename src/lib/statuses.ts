// Application statuses (must match the CHECK constraint on public.user_jobs.status).
// Plain module: safe to import from server, client and MCP code.
export const APPLICATION_STATUSES = [
  "new",
  "shortlisted",
  "applied",
  "interview",
  "offer",
  "rejected",
  "archived",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  new: "New",
  shortlisted: "Shortlisted",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  archived: "Archived",
};

export const STATUS_STYLES: Record<ApplicationStatus, string> = {
  new: "bg-slate-100 text-slate-700",
  shortlisted: "bg-indigo-50 text-indigo-700",
  applied: "bg-sky-50 text-sky-700",
  interview: "bg-amber-50 text-amber-800",
  offer: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-700",
  archived: "bg-slate-100 text-slate-500",
};

export function isApplicationStatus(value: unknown): value is ApplicationStatus {
  return typeof value === "string" && (APPLICATION_STATUSES as readonly string[]).includes(value);
}
