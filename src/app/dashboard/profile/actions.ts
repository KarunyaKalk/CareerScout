"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ProfileValues = {
  target_roles: string[];
  locations: string[];
  grad_year: number | null;
  skills: string[];
  resume_summary: string;
};

export type ProfileState = {
  status?: "success" | "error";
  message?: string;
  fieldErrors?: Partial<Record<keyof ProfileValues, string>>;
  values?: ProfileValues;
};

// "React, Next.js\nSQL" -> ["React", "Next.js", "SQL"] (trimmed, de-duplicated)
function toList(raw: FormDataEntryValue | null): string[] {
  const seen = new Set<string>();
  return String(raw ?? "")
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
}

const list = (max: number, label: string) =>
  z
    .array(z.string().max(100, `Each ${label} must be 100 characters or less.`))
    .max(max, `Add at most ${max} ${label}s.`);

const profileSchema = z.object({
  target_roles: list(20, "role"),
  locations: list(20, "location"),
  grad_year: z
    .number({ error: "Enter a valid year." })
    .int("Enter a valid year.")
    .min(2000, "Year must be 2000 or later.")
    .max(2100, "Year must be 2100 or earlier.")
    .nullable(),
  skills: list(100, "skill"),
  resume_summary: z.string().max(20000, "Resume summary must be 20,000 characters or less."),
});

export async function saveProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await requireUser();

  const gradRaw = String(formData.get("grad_year") ?? "").trim();
  const input = {
    target_roles: toList(formData.get("target_roles")),
    locations: toList(formData.get("locations")),
    grad_year: gradRaw === "" ? null : Number(gradRaw),
    skills: toList(formData.get("skills")),
    resume_summary: String(formData.get("resume_summary") ?? "").trim(),
  };

  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: ProfileState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof ProfileValues;
      fieldErrors[key] ??= issue.message;
    }
    return { status: "error", message: "Please fix the highlighted fields.", fieldErrors, values: input };
  }

  // Server client acts as the user, so RLS (profiles_*_own) also enforces ownership.
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").upsert(
    {
      user_id: user.id,
      ...parsed.data,
      resume_summary: parsed.data.resume_summary || null,
    },
    { onConflict: "user_id" },
  );
  if (error) {
    return { status: "error", message: "Could not save your profile. Please try again.", values: input };
  }

  return { status: "success", message: "Profile saved.", values: parsed.data };
}
