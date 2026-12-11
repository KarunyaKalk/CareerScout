"use client";

import { AlertTriangle } from "lucide-react";

// Error boundary for all dashboard pages (e.g. Supabase unavailable).
export default function DashboardError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-white px-6 py-12 text-center">
      <AlertTriangle className="mx-auto h-8 w-8 text-red-500" aria-hidden />
      <h2 className="mt-3 font-semibold">Something went wrong loading this page</h2>
      <p className="mt-1 text-sm text-slate-600">Your data is safe. Check your connection and try again.</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
      >
        Try again
      </button>
    </div>
  );
}
