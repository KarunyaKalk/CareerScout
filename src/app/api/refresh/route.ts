import { createHash, timingSafeEqual } from "node:crypto";
import { collectJobs } from "@/lib/collect";

// Scheduled job collection. Called by GitHub Actions (.github/workflows/collect-jobs.yml):
//   POST /api/refresh   Authorization: Bearer <CRON_SECRET>

export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return !!match && timingSafeEqual(digest(match[1]), digest(secret));
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await collectJobs();
    return Response.json({ ok: true, ...result });
  } catch (err) {
    console.error("[refresh] collection failed", err);
    return Response.json({ ok: false, error: "collection failed" }, { status: 500 });
  }
}

export function GET() {
  return Response.json({ error: "Method not allowed. Use POST." }, { status: 405, headers: { Allow: "POST" } });
}
