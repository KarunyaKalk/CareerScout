"use client";

import { useState } from "react";
import { Building2, CalendarDays, ChevronDown, ExternalLink, FileCheck2, Globe, MapPin } from "lucide-react";
import { DemoBadge, ScoreBadge } from "@/components/job-badges";
import { formatDate, linkHost, sourceLabel } from "@/lib/format";
import type { JobView } from "@/lib/jobs";
import { NotesEditor } from "./notes-editor";
import { StatusSelect } from "./status-select";

export function JobCard({ job }: { job: JobView }) {
  const [open, setOpen] = useState(false);
  const mine = job.mine;
  const hasClaudeNotes = Boolean(mine?.fit_notes || mine?.cover_note);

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
              onClick={() => setOpen((o) => !o)}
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
              {job.description ?? "No description available."}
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
