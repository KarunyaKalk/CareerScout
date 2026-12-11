import Link from "next/link";
import { Logo } from "@/components/logo";
import {
  ArrowRight,
  ClipboardList,
  PenLine,
  Plug,
  Search,
  Sparkles,
} from "lucide-react";

const features = [
  {
    icon: Search,
    title: "Fresh, deduplicated jobs",
    body: "We collect early-career roles across India on a schedule and remove duplicates, so you see each opening once.",
  },
  {
    icon: Sparkles,
    title: "Ranked by your own Claude",
    body: "Connect your Claude through MCP. It reads your resume, scores every job and explains the fit — no AI runs on our side.",
  },
  {
    icon: PenLine,
    title: "Notes you control",
    body: "Fit notes and cover notes written by Claude are saved to your account and fully editable before you apply.",
  },
  {
    icon: ClipboardList,
    title: "Track every application",
    body: "Move jobs from saved to applied to interview to offer, all in one place.",
  },
];

const steps = [
  "Sign in and add your resume and preferences.",
  "Connect CareerScout to Claude as a remote MCP server.",
  "Ask Claude to review new jobs — scores and notes appear in your dashboard.",
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-white text-slate-900">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-2 sm:gap-4">
            <a
              href="#how-it-works"
              className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
            >
              How it works
            </a>
            <Link
              href="/login"
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Sign up
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pt-20 pb-16 text-center sm:px-6 sm:pt-28">
          <p className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            <Plug className="h-3.5 w-3.5" aria-hidden />
            Bring your own Claude via MCP
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            Find better jobs.{" "}
            <span className="text-indigo-600">Apply smarter.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-600">
            Job discovery, personalized ranking and application tracking for
            early-career job seekers in India.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
            >
              Get started
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <a
              href="#features"
              className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              See features
            </a>
          </div>
        </section>

        <section id="features" className="border-t border-slate-100 bg-slate-50">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="rounded-xl border border-slate-200 bg-white p-6"
              >
                <Icon className="h-6 w-6 text-indigo-600" aria-hidden />
                <h2 className="mt-4 font-semibold">{title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight">
            How it works
          </h2>
          <ol className="mt-8 space-y-4">
            {steps.map((step, i) => (
              <li
                key={step}
                className="flex items-start gap-4 rounded-xl border border-slate-200 p-5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
                  {i + 1}
                </span>
                <span className="pt-0.5 text-slate-700">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-slate-500 sm:px-6">
          CareerScout Cloud · Built for early-career job seekers in India
        </div>
      </footer>
    </div>
  );
}
