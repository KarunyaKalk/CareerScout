// Public base URL of the app, used for Supabase Auth email redirects.
// Order: NEXT_PUBLIC_SITE_URL -> Vercel deployment URL (https) -> request origin.
// The scheme is taken as configured: local dev stays http://localhost:3000,
// production should be set to the https:// Vercel URL. Never forced to https.
export function getSiteUrl(requestOrigin?: string | null): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL &&
      `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
    requestOrigin,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return url.origin; // strips trailing slash/path
      }
    } catch {
      // ignore malformed values and try the next candidate
    }
  }
  return "http://localhost:3000";
}
