"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { APPLICATION_STATUSES, STATUS_LABELS, type ApplicationStatus } from "@/lib/statuses";
import { updateApplicationStatus } from "./actions";

export function StatusSelect({
  jobId,
  status,
  onChange,
  compact = false,
}: {
  jobId: string;
  status: ApplicationStatus;
  onChange?: (status: ApplicationStatus) => void;
  compact?: boolean;
}) {
  const [value, setValue] = useState(status);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={`status-${jobId}`} className={compact ? "sr-only" : "text-xs font-medium text-slate-500"}>
          Status
        </label>
        <select
          id={`status-${jobId}`}
          value={value}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.value as ApplicationStatus;
            const previous = value;
            setValue(next); // optimistic
            setError(null);
            onChange?.(next);
            startTransition(async () => {
              const result = await updateApplicationStatus(jobId, next);
              if (!result.ok) {
                setValue(previous);
                onChange?.(previous);
                setError(result.error);
              }
            });
          }}
          className="rounded-lg border border-slate-300 bg-white py-1 pr-7 pl-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60"
        >
          {APPLICATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" aria-label="Saving" />}
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
