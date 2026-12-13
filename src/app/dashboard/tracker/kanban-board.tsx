"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLink, GripVertical, Loader2 } from "lucide-react";
import { DemoBadge, ScoreBadge } from "@/components/job-badges";
import type { JobView } from "@/lib/jobs";
import { APPLICATION_STATUSES, STATUS_LABELS, STATUS_STYLES, type ApplicationStatus } from "@/lib/statuses";
import { updateApplicationStatus } from "../jobs/actions";

export function KanbanBoard({ initialJobs }: { initialJobs: JobView[] }) {
  const [jobs, setJobs] = useState(initialJobs);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<ApplicationStatus | null>(null);
  const [, startTransition] = useTransition();

  const setStatus = (id: string, status: ApplicationStatus) =>
    setJobs((js) => js.map((j) => (j.id === id && j.mine ? { ...j, mine: { ...j.mine, status } } : j)));

  function move(id: string, status: ApplicationStatus) {
    const job = jobs.find((j) => j.id === id);
    if (!job?.mine || job.mine.status === status) return;
    const previous = job.mine.status;
    setStatus(id, status); // optimistic
    setError(null);
    setSavingId(id);
    startTransition(async () => {
      const result = await updateApplicationStatus(id, status);
      if (!result.ok) {
        setStatus(id, previous);
        setError(`Couldn't move “${job.title}”: ${result.error}`);
      }
      setSavingId(null);
    });
  }

  return (
    <div>
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>
      )}
      <p className="mb-3 text-xs text-slate-500">
        Drag cards between columns, or use the status menu on each card. Changes save automatically.
      </p>
      <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
        <div className="flex gap-4">
          {APPLICATION_STATUSES.map((status) => {
            const column = jobs
              .filter((j) => j.mine?.status === status)
              .sort((a, b) => (b.mine?.score ?? 0) - (a.mine?.score ?? 0));
            return (
              <section
                key={status}
                aria-label={`${STATUS_LABELS[status]} (${column.length})`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(status);
                }}
                onDragLeave={() => setDragOver((s) => (s === status ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(null);
                  const id = e.dataTransfer.getData("text/plain");
                  if (id) move(id, status);
                }}
                className={`flex w-64 shrink-0 flex-col rounded-xl border p-3 transition-colors ${
                  dragOver === status ? "border-indigo-400 bg-indigo-50" : "border-slate-200 bg-slate-100/70"
                }`}
              >
                <h2 className="mb-3 flex items-center justify-between px-1">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}>
                    {STATUS_LABELS[status]}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{column.length}</span>
                </h2>
                <div className="flex min-h-24 flex-1 flex-col gap-3">
                  {column.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">
                      Drop jobs here
                    </p>
                  ) : (
                    column.map((job) => (
                      <TrackerCard key={job.id} job={job} saving={savingId === job.id} onMove={move} />
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TrackerCard({
  job,
  saving,
  onMove,
}: {
  job: JobView;
  saving: boolean;
  onMove: (id: string, status: ApplicationStatus) => void;
}) {
  return (
    <article
      draggable
      data-job-id={job.id}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", job.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="cursor-grab rounded-lg border border-slate-200 bg-white p-3 shadow-sm active:cursor-grabbing"
    >
      <div className="flex items-start gap-2">
        <GripVertical className="mt-0.5 hidden h-4 w-4 shrink-0 text-slate-300 sm:block" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-5 font-semibold text-slate-900">{job.title}</p>
          <p className="mt-0.5 truncate text-xs text-slate-600">
            {job.company} · {job.location ?? "—"}
          </p>
        </div>
        <ScoreBadge score={job.mine?.score} size="sm" />
      </div>
      {job.is_demo && (
        <div className="mt-2">
          <DemoBadge />
        </div>
      )}
      {job.mine?.fit_notes && <p className="mt-2 line-clamp-2 text-xs text-slate-600">{job.mine.fit_notes}</p>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <label className="sr-only" htmlFor={`tracker-status-${job.id}`}>Move “{job.title}” to</label>
        <select
          id={`tracker-status-${job.id}`}
          value={job.mine?.status}
          disabled={saving}
          onChange={(e) => onMove(job.id, e.target.value as ApplicationStatus)}
          className="min-w-0 rounded-md border border-slate-300 bg-white py-0.5 pr-6 pl-1.5 text-xs text-slate-700 disabled:opacity-60"
        >
          {APPLICATION_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" aria-label="Saving" />}
          <Link
            href={`/dashboard/jobs?role=${encodeURIComponent(job.title)}`}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
          >
            Notes
          </Link>
          <a
            href={job.apply_link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={job.is_demo ? "Open demo link" : "Open application page"}
            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            {job.is_demo ? "Demo" : "Apply"} <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>
      </div>
    </article>
  );
}
