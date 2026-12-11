import type { Metadata } from "next";
import { Suspense } from "react";
import { Briefcase, LogOut, Plug, UserRound } from "lucide-react";
import { Logo } from "@/components/logo";
import { requireUser } from "@/lib/auth";
import { logout } from "../(auth)/actions";

export const metadata: Metadata = { title: "Dashboard · CareerScout Cloud" };

export default function DashboardPage() {
  return (
    <div className="flex flex-1 flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <Suspense fallback={<div className="h-5 w-40 animate-pulse rounded bg-slate-100" />}>
            <UserMenu />
          </Suspense>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<div className="h-8 w-64 animate-pulse rounded bg-slate-200" />}>
          <Greeting />
        </Suspense>

        <div className="mt-8 grid gap-6 md:grid-cols-3">
          <Card
            icon={UserRound}
            title="Your profile"
            body="Add target roles, locations, skills and a resume summary so Claude can rank jobs for you."
          />
          <Card
            icon={Plug}
            title="Connect Claude"
            body="Connect CareerScout to your Claude as a remote MCP server to score jobs and write notes."
          />
          <Card
            icon={Briefcase}
            title="Your jobs"
            body="Ranked jobs, editable fit notes and cover notes, and your application tracker will appear here."
          />
        </div>
      </main>
    </div>
  );
}

async function UserMenu() {
  const user = await requireUser();
  return (
    <div className="flex items-center gap-4">
      <span className="hidden text-sm text-slate-600 sm:inline">{user.email}</span>
      <form action={logout}>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Log out
        </button>
      </form>
    </div>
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
  icon: Icon,
  title,
  body,
}: {
  icon: typeof Briefcase;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <Icon className="h-6 w-6 text-indigo-600" aria-hidden />
      <h2 className="mt-4 font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
      <p className="mt-4 text-xs font-medium uppercase tracking-wide text-slate-400">
        Coming soon
      </p>
    </div>
  );
}
