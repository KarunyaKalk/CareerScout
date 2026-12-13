"use client";

import { useState, useTransition } from "react";
import { Archive, Building2, CalendarDays, ChevronDown, Clock, ExternalLink, FileCheck2, Globe, Loader2, MapPin } from "lucide-react";
import { DemoBadge, ScoreBadge } from "@/components/job-badges";
import { formatDate, linkHost, sourceLabel } from "@/lib/format";
import type { JobView } from "@/lib/jobs";
import { answerClosedJob, loadJobDescription } from "./actions";
import { NotesEditor } from "./notes-editor";
import { StatusSelect } from "./status-select";

export function JobCard({ job }: { job: JobView }) {
  const [open, setOpen] = useState(false);
  // undefined = not loaded yet; the list never carries descriptions (page weight).
  const [description, setDescription] = useState<string | null | undefined>(undefined);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const mine = job.mine;
  const hasClaudeNotes = Boolean(mine?.fit_notes || mine?.cover_note);
  const inHistory = mine?.closed_answer === "applied";

  function toggleDetails() {
    const next = !open;
    setOpen(next);
    if (next && description === undefined) {
      setDescriptionError(null);
      loadJobDescription(job.id)
        .then((r) => (r.ok ? setDescription(r.description) : setDescriptionError(r.error)))
        .catch(() => setDescriptionError("Could not load the description."));
    }
  }

  return (
    <article data-job-id={job.id} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-4 p-5">
        <ScoreBadge score={mine?.score} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-slate-900">
              <a
                href={job.apply_link}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-indigo-600 hover:underline"
                title={job.is_demo ? "Fictional demo link" : `Open the application page on ${linkHost(job.apply_link)}`}
              >
                {job.title}
              </a>
            </h3>
            {job.is_demo && <DemoBadge />}
            {inHistory ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                <Archive className="h-3 w-3" aria-hidden /> In History · applied
              </span>
            ) : (
              job.closed_at && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                  <Clock className="h-3 w-3" aria-hidden /> {job.closed_reason === "expired" ? "Older posting · may be closed" : "Posting closed"}
                </span>
              )
            )}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-3.5 w-3.5" aria-hidden /> {job.company}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" aria-hidden /> {job.location ?? "Location not listed"}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden /> {formatDate(job.posted_date)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Globe className="h-3.5 w-3.5" aria-hidden /> {sourceLabel(job.source)}
            </span>
          </p>

          {job.resume_match && (
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <FileCheck2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
              {job.resume_match.length > 0 ? (
                <>
                  <span className="font-medium">Resume match:</span>
                  {job.resume_match.slice(0, 8).map((s) => (
                    <span key={s} className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">{s}</span>
                  ))}
                  {job.resume_match.length > 8 && <span>+{job.resume_match.length - 8} more</span>}
                </>
              ) : (
                <span>Matches your resume&apos;s job area</span>
              )}
            </p>
          )}

          {job.closed_at && !mine?.closed_answer && <ClosedQuestion job={job} />}
          {inHistory && <UndoHistory jobId={job.id} />}

          {mine?.fit_notes && !open && (
            <p className="mt-3 line-clamp-2 text-sm text-slate-700">
              <span className="font-medium text-slate-900">Fit: </span>
              {mine.fit_notes}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {job.is_demo ? (
              <a
                href={job.apply_link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Demo link (fictional) <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            ) : (
              <a
                href={job.apply_link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
              >
                Apply now <ExternalLink className="h-4 w-4" aria-hidden />
                <span className="hidden font-normal text-indigo-100 sm:inline">· {linkHost(job.apply_link)}</span>
              </a>
            )}
            <StatusSelect jobId={job.id} status={mine?.status ?? "new"} />
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`details-${job.id}`}
              onClick={toggleDetails}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
            >
              {open ? "Hide" : hasClaudeNotes ? "View & edit notes" : "Details & notes"}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div id={`details-${job.id}`} className="grid gap-6 border-t border-slate-100 bg-slate-50/60 p-5 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Job description</h4>
            <p className="mt-2 text-sm leading-6 whitespace-pre-line text-slate-700">
              {descriptionError ??
                (description === undefined ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Loading description…
                  </span>
                ) : (
                  description ?? "No description available."
                ))}
            </p>
            {mine?.scored_at && (
              <p className="mt-3 text-xs text-slate-500">Scored by Claude on {formatDate(mine.scored_at)}</p>
            )}
          </div>
          <div className="lg:col-span-3">
            <NotesEditor
              jobId={job.id}
              initial={{
                fit_notes: mine?.fit_notes ?? "",
                cover_note: mine?.cover_note ?? "",
                user_note: mine?.user_note ?? "",
                score: mine?.score ?? null,
              }}
            />
          </div>
        </div>
      )}
    </article>
  );
}

/** Asked once a posting closes. Jobs are never removed without the user's "yes". */
function ClosedQuestion({ job }: { job: JobView }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const answer = (value: "applied" | "not_applied") =>
    startTransition(async () => {
      setError(null);
      const result = await answerClosedJob(job.id, value);
      if (!result.ok) setError(result.error);
    });

  return (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" data-closed-question>
      <p>
        {job.closed_reason === "expired"
          ? "This posting is over 60 days old and is probably closed."
          : "This posting is no longer listed on the company's careers page."}{" "}
        <strong>Have you applied to it?</strong>
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => answer("applied")}
          className="rounded-lg bg-amber-900 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
        >
          Yes, move it to History
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => answer("not_applied")}
          className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
        >
          No, keep it in my list
        </button>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="Saving" />}
        {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      </div>
    </div>
  );
}

function UndoHistory({ jobId }: { jobId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <p className="mt-2 text-xs text-slate-500">
      Kept in your History because you applied.{" "}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await answerClosedJob(jobId, null);
            setError(result.ok ? null : result.error);
          })
        }
        className="font-semibold text-indigo-600 hover:text-indigo-500 disabled:opacity-60"
      >
        {pending ? "Moving…" : "Move back to my jobs"}
      </button>
      {error && <span role="alert" className="ml-2 text-red-700">{error}</span>}
    </p>
  );
}
