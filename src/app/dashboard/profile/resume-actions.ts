"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { analyzeResume, MAX_RESUMES, RESUME_TRACKS } from "@/lib/resume/extract";
import { readResumeFile } from "@/lib/resume/read-file";
import { createClient } from "@/lib/supabase/server";

// Resume upload/edit/delete. Writes go through the user's own Supabase client,
// so RLS (resumes_*_own) enforces ownership; a DB trigger caps it at 3 resumes.


export type ResumeActionState = { status?: "success" | "error"; message?: string };
export type ActionResult = { ok: true } | { ok: false; error: string };

export async function uploadResume(_prev: ResumeActionState, formData: FormData): Promise<ResumeActionState> {
  const user = await requireUser();
  const file = formData.get("resume");
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: "Choose a resume file to upload." };

  const supabase = await createClient();
  const { count } = await supabase.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  if ((count ?? 0) >= MAX_RESUMES) {
    return { status: "error", message: `You can upload at most ${MAX_RESUMES} resumes. Delete one first.` };
  }

  const read = await readResumeFile(file);
  if (!read.ok) return { status: "error", message: read.error };

  const { skills, tracks } = analyzeResume(read.text);
  const fileName = file.name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200) || "resume";
  const { error } = await supabase
    .from("resumes")
    .insert({ user_id: user.id, file_name: fileName, content: read.text, skills, tracks });
  if (error) {
    return {
      status: "error",
      message: error.code === "P0001" ? `You can upload at most ${MAX_RESUMES} resumes.` : "Could not save the resume. Please try again.",
    };
  }

  refresh();
  return {
    status: "success",
    message: `Uploaded ${fileName}: found ${skills.length} skill${skills.length === 1 ? "" : "s"}.`,
  };
}

const resumeId = z.uuid();

export async function deleteResume(id: unknown): Promise<ActionResult> {
  const parsed = resumeId.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid resume." };
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("resumes").delete().eq("id", parsed.data).eq("user_id", user.id);
  if (error) return { ok: false, error: "Could not delete the resume. Please try again." };
  refresh();
  return { ok: true };
}

const editSchema = z.object({
  id: resumeId,
  skills: z.array(z.string().min(1).max(60, "Each skill must be 60 characters or less.")).max(150, "Keep it to 150 skills or fewer."),
  tracks: z.array(z.enum(RESUME_TRACKS as [string, ...string[]])),
});

/** Saves the user's corrections to the detected skills and job tracks. */
export async function saveResumeFilters(id: unknown, skills: unknown, tracks: unknown): Promise<ActionResult> {
  const parsed = editSchema.safeParse({ id, skills, tracks });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();

  const seen = new Set<string>();
  const cleanSkills = parsed.data.skills
    .map((s) => s.trim())
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));

  const supabase = await createClient();
  const { error } = await supabase
    .from("resumes")
    .update({ skills: cleanSkills, tracks: [...new Set(parsed.data.tracks)] })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id);
  if (error) return { ok: false, error: "Could not save. Please try again." };
  refresh();
  return { ok: true };
}
