import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Briefcase, Plug, UserRound } from "lucide-react";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Dashboard · CareerScout Cloud" };

export default function DashboardPage() {
  return (
    <>
      <Suspense fallback={<div className="h-8 w-64 animate-pulse rounded bg-slate-200" />}>
        <Greeting />
      </Suspense>

      <div className="mt-8 grid gap-6 md:grid-cols-3">
        <Card
          href="/dashboard/profile"
          icon={UserRound}
          title="Your profile"
          body="Add target roles, locations, skills and a resume summary so Claude can rank jobs for you."
          cta="Edit profile"
        />
        <Card
          href="/dashboard/connect"
          icon={Plug}
          title="Connect Claude"
          body="Create a connector credential and add CareerScout to your Claude as a remote MCP server."
          cta="Set up connector"
        />
        <Card
          icon={Briefcase}
          title="Your jobs"
          body="Ranked jobs, editable fit notes and cover notes, and your application tracker will appear here."
        />
      </div>
    </>
  );
}

async function Greeting() {
  const user = await requireUser();
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-600">Signed in as {user.email}</p>
    </div>
  );
}

function Card({
  href,
  icon: Icon,
  title,
  body,
  cta,
}: {
  href?: string;
  icon: typeof Briefcase;
  title: string;
  body: string;
  cta?: string;
}) {
  const content = (
    <>
      <Icon className="h-6 w-6 text-indigo-600" aria-hidden />
      <h2 className="mt-4 font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
      {href ? (
        <p className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-indigo-600">
          {cta} <ArrowRight className="h-4 w-4" aria-hidden />
        </p>
      ) : (
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-slate-400">Coming soon</p>
      )}
    </>
  );
  return href ? (
    <Link href={href} className="rounded-xl border border-slate-200 bg-white p-6 hover:border-indigo-300 hover:shadow-sm">
      {content}
    </Link>
  ) : (
    <div className="rounded-xl border border-slate-200 bg-white p-6">{content}</div>
  );
}
