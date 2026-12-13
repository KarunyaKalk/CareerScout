"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { CheckCircle2, FileText, Loader2, Pencil, Search, Trash2, Upload } from "lucide-react";
import { deleteResume, saveResumeFilters, uploadResume, type ResumeActionState } from "./resume-actions";

export type ResumeItem = {
  id: string;
  file_name: string;
  skills: string[];
  tracks: string[];
  created_at: string;
};

const MAX = 3;
const TRACKS = ["software", "data", "product", "design"] as const;
const TRACK_LABELS: Record<string, string> = {
  software: "Software",
  data: "Data",
  product: "Product",
  design: "Design",
};

export function Resumes({ resumes }: { resumes: ResumeItem[] }) {
  const [state, formAction, pending] = useActionState<ResumeActionState, FormData>(uploadResume, {});
  const full = resumes.length >= MAX;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Resumes <span className="font-normal text-slate-500">({resumes.length}/{MAX})</span></h2>
        {resumes.length > 0 && (
          <Link href="/dashboard/jobs?resume=all" className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
            Find jobs matching my resumes →
          </Link>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Upload up to {MAX} resumes (PDF or .txt, max 4 MB), e.g. one per role you&apos;re targeting. We detect your
        skills and job areas with keyword matching and use them as a filter on the Jobs page. Your Claude also reads
        them through <code className="font-mono text-xs">get_profile</code>. Only the text is stored, not the file.
      </p>

      {/* React resets the file input after the action completes. */}
      <form
        action={formAction}
        className="mt-4 flex flex-wrap items-center gap-3"
      >
        <label htmlFor="resume-file" className="sr-only">Resume file</label>
        <input
          id="resume-file"
          name="resume"
          type="file"
          required
          disabled={full || pending}
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          className="block text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={full || pending}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
          {pending ? "Reading resume…" : "Upload resume"}
        </button>
      </form>
      {full && <p className="mt-2 text-sm text-slate-500">You&apos;ve reached {MAX} resumes. Delete one to upload another.</p>}
      {!pending && state.status === "success" && (
        <p role="status" className="mt-2 inline-flex items-center gap-1.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> {state.message}
        </p>
      )}
      {!pending && state.status === "error" && <p role="alert" className="mt-2 text-sm text-red-700">{state.message}</p>}

      {resumes.length > 0 && (
        <ul className="mt-5 space-y-3">
          {resumes.map((r) => (
            <ResumeCard key={r.id} resume={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ResumeCard({ resume }: { resume: ResumeItem }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function remove() {
    if (!confirm(`Delete ${resume.file_name}?`)) return;
    setError(null);
    startTransition(async () => {
      const res = await deleteResume(resume.id);
      if (!res.ok) setError(res.error);
    });
  }

  function save(formData: FormData) {
    const skills = String(formData.get("skills") ?? "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    const tracks = formData.getAll("tracks").map(String);
    setError(null);
    startTransition(async () => {
      const res = await saveResumeFilters(resume.id, skills, tracks);
      if (res.ok) setEditing(false);
      else setError(res.error);
    });
  }

  return (
    <li className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden />
          <div className="min-w-0">
            <p className="truncate font-medium">{resume.file_name}</p>
            <p className="text-xs text-slate-500">Uploaded {resume.created_at.slice(0, 10)}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Link
            href={`/dashboard/jobs?resume=${resume.id}`}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
          >
            <Search className="h-4 w-4" aria-hidden /> Matching jobs
          </Link>
          <button
            type="button"
            onClick={() => setEditing((e) => !e)}
            disabled={isPending}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            <Pencil className="h-4 w-4" aria-hidden /> {editing ? "Cancel" : "Edit"}
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={isPending}
            aria-label={`Delete ${resume.file_name}`}
            className="inline-flex items-center rounded-md px-2 py-1 text-sm text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            {isPending && !editing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
          </button>
        </div>
      </div>

      {editing ? (
        <form action={save} className="mt-3 space-y-3">
          <fieldset>
            <legend className="text-xs font-medium text-slate-600">Job areas to search</legend>
            <div className="mt-1 flex flex-wrap gap-3">
              {TRACKS.map((t) => (
                <label key={t} className="inline-flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="tracks" value={t} defaultChecked={resume.tracks.includes(t)} className="rounded border-slate-300" />
                  {TRACK_LABELS[t]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={`skills-${resume.id}`} className="text-xs font-medium text-slate-600">Skills (comma-separated)</label>
            <textarea
              id={`skills-${resume.id}`}
              name="skills"
              rows={3}
              defaultValue={resume.skills.join(", ")}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save filters
          </button>
        </form>
      ) : (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-slate-600">
            <span className="font-medium">Job areas:</span>{" "}
            {resume.tracks.length ? resume.tracks.map((t) => TRACK_LABELS[t] ?? t).join(", ") : "none detected (click Edit to choose)"}
          </p>
          {resume.skills.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Detected skills">
              {resume.skills.map((s) => (
                <li key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{s}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No skills detected. Click Edit to add them.</p>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </li>
  );
}
