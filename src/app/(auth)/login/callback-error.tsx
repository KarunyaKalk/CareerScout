"use client";

import { useSearchParams } from "next/navigation";

const MESSAGES: Record<string, string> = {
  otp_expired: "That confirmation link has expired. Sign up again to get a new one.",
  exchange_failed:
    "We couldn't sign you in from that link. If you opened it in a different browser, your email is probably confirmed. Log in below.",
};

export function CallbackError() {
  const code = useSearchParams().get("error");
  if (!code) return null;
  return (
    <p role="alert" className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
      {MESSAGES[code] ?? "Email confirmation failed. Try logging in, or sign up again."}
    </p>
  );
}
