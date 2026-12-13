import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "./profile-form";
import { Resumes } from "./resumes";

export const metadata: Metadata = { title: "Profile · CareerScout Cloud" };

export default function ProfilePage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight">Your profile</h1>
      <p className="mt-1 text-sm text-slate-600">
        Claude reads this through the <code className="font-mono text-xs">get_profile</code> tool to rank jobs for you.
      </p>
      <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6">
        <Suspense fallback={<div className="h-28 animate-pulse rounded-lg bg-slate-100" aria-busy="true" aria-label="Loading resumes" />}>
          <ResumesLoader />
        </Suspense>
      </div>
      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6">
        <Suspense fallback={<FormSkeleton />}>
          <ProfileLoader />
        </Suspense>
      </div>
    </div>
  );
}

async function ResumesLoader() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("resumes")
    .select("id, file_name, skills, tracks, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (error) {
    return <p role="alert" className="text-sm text-red-700">Could not load your resumes. Refresh to try again.</p>;
  }
  return <Resumes resumes={data ?? []} />;
}

async function ProfileLoader() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("target_roles, locations, grad_year, skills, resume_summary")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return <p role="alert" className="text-sm text-red-700">Could not load your profile. Refresh to try again.</p>;
  }

  return (
    <ProfileForm
      initial={{
        target_roles: data?.target_roles ?? [],
        locations: data?.locations ?? [],
        grad_year: data?.grad_year ?? null,
        skills: data?.skills ?? [],
        resume_summary: data?.resume_summary ?? "",
      }}
    />
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading profile">
      {[0, 1, 2, 3].map((i) => (
        <div key={i}>
          <div className="h-4 w-32 animate-pulse rounded bg-slate-100" />
          <div className="mt-2 h-9 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ))}
      <div className="h-40 animate-pulse rounded-lg bg-slate-100" />
    </div>
  );
}
