"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { APPLICATION_STATUSES } from "@/lib/statuses";
import { getJobDescription } from "@/lib/jobs";
import { createClient } from "@/lib/supabase/server";

// Mutations for the jobs dashboard and tracker. Each action re-verifies the
// session and writes through the user's own Supabase client, so RLS
// (user_jobs_*_own) guarantees users can only change their own rows.

export type ActionResult = { ok: true } | { ok: false; error: string };

const jobId = z.uuid();
const note = z
  .string()
  .max(10000, "Notes must be 10,000 characters or less.")
  .transform((v) => (v.trim() === "" ? null : v));

// score: omitted = unchanged, null = cleared, 1-10 = the user's own rating (overrides Claude's).
const score = z.number().int().min(1, "Score must be 1-10.").max(10, "Score must be 1-10.").nullable().optional();
const notesSchema = z.object({ fit_notes: note, cover_note: note, user_note: note, score });

async function upsertMine(jobIdValue: string, fields: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("user_jobs")
    .upsert({ user_id: user.id, job_id: jobIdValue, ...fields }, { onConflict: "user_id,job_id" });
  if (error) {
    return { ok: false, error: error.code === "23503" ? "This job no longer exists." : "Could not save. Please try again." };
  }
  refresh();
  return { ok: true };
}

export async function updateApplicationStatus(id: unknown, status: unknown): Promise<ActionResult> {
  const parsed = z.object({ id: jobId, status: z.enum(APPLICATION_STATUSES) }).safeParse({ id, status });
  if (!parsed.success) return { ok: false, error: "Invalid job or status." };
  return upsertMine(parsed.data.id, { status: parsed.data.status });
}

export async function saveJobNotes(id: unknown, notes: unknown): Promise<ActionResult> {
  const idParsed = jobId.safeParse(id);
  if (!idParsed.success) return { ok: false, error: "Invalid job." };
  const parsed = notesSchema.safeParse(notes);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { score: newScore, ...fields } = parsed.data;
  return upsertMine(idParsed.data, newScore === undefined ? fields : { ...fields, score: newScore });
}

/**
 * Answer "Did you apply?" for a job whose posting closed.
 * - "applied": moves the job to History and marks it Applied (a later stage such as
 *   Interview or Offer is kept).
 * - "not_applied": the job stays in the jobs list as it is; the question is not asked again.
 * - null: undo (from History, the job returns to the list and the question comes back).
 */
export async function answerClosedJob(id: unknown, answer: unknown): Promise<ActionResult> {
  const parsed = z
    .object({ id: jobId, answer: z.enum(["applied", "not_applied"]).nullable() })
    .safeParse({ id, answer });
  if (!parsed.success) return { ok: false, error: "Invalid job or answer." };
  const user = await requireUser();
  const supabase = await createClient();

  const fields: Record<string, unknown> = { closed_answer: parsed.data.answer };
  if (parsed.data.answer === "applied") {
    const { data: row } = await supabase
      .from("user_jobs")
      .select("status")
      .eq("user_id", user.id)
      .eq("job_id", parsed.data.id)
      .maybeSingle();
    if (!row || row.status === "new" || row.status === "shortlisted") fields.status = "applied";
  }
  return upsertMine(parsed.data.id, fields);
}

/** The job's full description, loaded when its card's "Details" panel opens. */
export async function loadJobDescription(id: unknown): Promise<{ ok: true; description: string | null } | { ok: false; error: string }> {
  const parsed = jobId.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid job." };
  await requireUser();
  try {
    return { ok: true, description: await getJobDescription(parsed.data) };
  } catch {
    return { ok: false, error: "Could not load the description." };
  }
}
