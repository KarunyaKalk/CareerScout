import { FlaskConical } from "lucide-react";
import { STATUS_LABELS, STATUS_STYLES, type ApplicationStatus } from "@/lib/statuses";

export function ScoreBadge({ score, size = "md" }: { score: number | null | undefined; size?: "sm" | "md" }) {
  const dims = size === "sm" ? "h-7 min-w-7 text-xs" : "h-10 min-w-10 text-sm";
  if (score == null) {
    return (
      <span
        title="Not scored yet. Ask Claude to score your new jobs."
        className={`inline-flex ${dims} items-center justify-center rounded-lg border border-dashed border-slate-300 px-1.5 font-medium text-slate-400`}
      >
        —
      </span>
    );
  }
  const tone =
    score >= 8 ? "bg-emerald-600 text-white" : score >= 6 ? "bg-indigo-600 text-white" : score >= 4 ? "bg-amber-500 text-white" : "bg-slate-400 text-white";
  return (
    <span title={`Match score ${score}/10`} className={`inline-flex ${dims} items-center justify-center rounded-lg px-1.5 font-bold ${tone}`}>
      {score}
      <span className="sr-only"> out of 10</span>
    </span>
  );
}

export function DemoBadge() {
  return (
    <span
      title="Fictional listing created for demos. Not a real job opening."
      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800"
    >
      <FlaskConical className="h-3 w-3" aria-hidden />
      Fictional demo
    </span>
  );
}

export function StatusPill({ status }: { status: ApplicationStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
