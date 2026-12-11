"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { saveJobNotes } from "./actions";

type Notes = { fit_notes: string; cover_note: string; user_note: string };

const FIELDS: { key: keyof Notes; label: string; hint: string; rows: number }[] = [
  { key: "fit_notes", label: "Fit notes", hint: "Why this job matches (or doesn't). Written by Claude, yours to edit.", rows: 4 },
  { key: "cover_note", label: "Cover note", hint: "Tailored cover note draft. Edit before you send it.", rows: 6 },
  { key: "user_note", label: "My notes", hint: "Private notes: referrals, deadlines, contacts.", rows: 3 },
];

export function NotesEditor({ jobId, initial }: { jobId: string; initial: Notes }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = FIELDS.some(({ key }) => draft[key] !== saved[key]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setStatus(null);
        startTransition(async () => {
          const result = await saveJobNotes(jobId, draft);
          if (result.ok) {
            setSaved(draft);
            setStatus({ type: "success", message: "Notes saved." });
          } else {
            setStatus({ type: "error", message: result.error });
          }
        });
      }}
    >
      {FIELDS.map(({ key, label, hint, rows }) => (
        <div key={key}>
          <label htmlFor={`${key}-${jobId}`} className="block text-xs font-semibold text-slate-700">
            {label}
          </label>
          <textarea
            id={`${key}-${jobId}`}
            rows={rows}
            maxLength={10000}
            value={draft[key]}
            placeholder={key === "user_note" ? "" : "Nothing yet. Ask Claude to score this job via MCP, or write your own."}
            onChange={(e) => {
              setDraft((d) => ({ ...d, [key]: e.target.value }));
              setStatus(null);
            }}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm leading-6 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
          />
          <p className="mt-1 text-xs text-slate-500">{hint}</p>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || !dirty}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {pending ? "Saving…" : "Save notes"}
        </button>
        {dirty && !pending && (
          <button
            type="button"
            onClick={() => setDraft(saved)}
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Discard changes
          </button>
        )}
        {status?.type === "success" && !dirty && (
          <p role="status" className="inline-flex items-center gap-1.5 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> {status.message}
          </p>
        )}
        {status?.type === "error" && <p role="alert" className="text-sm text-red-700">{status.message}</p>}
      </div>
    </form>
  );
}
