"use client";

import { useActionState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { saveProfile, type ProfileState, type ProfileValues } from "./actions";

const inputClass =
  "mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none aria-invalid:border-red-400";

export function ProfileForm({ initial }: { initial: ProfileValues }) {
  const [state, formAction, pending] = useActionState<ProfileState, FormData>(saveProfile, {});
  const v = state.values ?? initial;
  const err = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-6">
      <Field
        id="target_roles"
        label="Target roles"
        hint="Comma-separated, e.g. Software Engineer, Data Analyst"
        error={err.target_roles}
      >
        <input id="target_roles" name="target_roles" defaultValue={v.target_roles.join(", ")} aria-invalid={!!err.target_roles} className={inputClass} />
      </Field>

      <Field id="locations" label="Preferred locations" hint="Comma-separated, e.g. Bengaluru, Pune, Remote" error={err.locations}>
        <input id="locations" name="locations" defaultValue={v.locations.join(", ")} aria-invalid={!!err.locations} className={inputClass} />
      </Field>

      <Field id="grad_year" label="Graduation year" hint="Optional" error={err.grad_year}>
        <input
          id="grad_year"
          name="grad_year"
          type="number"
          inputMode="numeric"
          min={2000}
          max={2100}
          defaultValue={v.grad_year ?? ""}
          aria-invalid={!!err.grad_year}
          className={`${inputClass} sm:max-w-40`}
        />
      </Field>

      <Field id="skills" label="Skills" hint="Comma-separated, e.g. Python, SQL, React" error={err.skills}>
        <input id="skills" name="skills" defaultValue={v.skills.join(", ")} aria-invalid={!!err.skills} className={inputClass} />
      </Field>

      <Field
        id="resume_summary"
        label="Resume summary"
        hint="Paste your resume or a summary as plain text. Claude reads this to score jobs."
        error={err.resume_summary}
      >
        <textarea
          id="resume_summary"
          name="resume_summary"
          rows={10}
          maxLength={20000}
          defaultValue={v.resume_summary}
          aria-invalid={!!err.resume_summary}
          className={inputClass}
        />
      </Field>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {pending ? "Saving…" : "Save profile"}
        </button>
        {!pending && state.status === "success" && (
          <p role="status" className="inline-flex items-center gap-1.5 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> {state.message}
          </p>
        )}
        {!pending && state.status === "error" && (
          <p role="alert" className="text-sm text-red-700">{state.message}</p>
        )}
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-red-700">{error}</p>
      ) : (
        hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}
