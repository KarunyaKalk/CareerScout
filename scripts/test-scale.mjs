// Scale test: a user with hundreds of scored jobs, more jobs than one page holds.
//
// Usage: npm run test:scale -- [baseUrl]   (default http://localhost:3000)
//
// Guards two bugs that only appear once the job table grows (jobs are never deleted):
//  - MCP list_new_jobs / search_jobs used to put every scored job id into the request URL,
//    which breaks after a few hundred ids;
//  - the jobs page used to load only the newest 300 jobs, hiding a user's own older jobs.
// Creates 1 temporary user + 1150 temporary fixture jobs, deletes them afterwards.
// Reads credentials from .env.local; never prints keys, tokens or cookies.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { createFixtureJobs, deleteFixtureJobs } from "./fixtures.mjs";

for (const line of (() => { try { return readFileSync(".env.local", "utf8").split("\n"); } catch { return []; } })()) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  console.error("Missing Supabase env vars (.env.local).");
  process.exit(2);
}
const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

let passed = 0;
let failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? `  -> ${detail}` : ""}`);
  }
}

const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

async function call(token, name, args = {}) {
  const res = await fetch(`${BASE}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const body = await res.json();
  return { status: res.status, isError: !!body.result?.isError, data: body.result?.structuredContent, text: body.result?.content?.[0]?.text };
}

const jobIdsIn = (html) => [...html.matchAll(/data-job-id="([0-9a-f-]{36})"/g)].map((m) => m[1]);

const SCORED = 1100; // over Supabase's 1000-row page and the ~1000-id URL limit
let userId = null;
try {
  // User + connector token + browser session cookie.
  const email = `careerscout-scale-test-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const { data: u, error: uErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (uErr) throw new Error(`createUser: ${uErr.message}`);
  userId = u.user.id;
  const token = "csk_" + randomBytes(32).toString("base64url");
  await admin.from("connector_credentials").insert({ user_id: userId, token_hash: sha256(token) });
  const { data: s, error: sErr } = await createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } }).auth.signInWithPassword({ email, password });
  if (sErr) throw new Error(`signIn: ${sErr.message}`);
  const ref = new URL(SUPABASE_URL).hostname.split(".")[0];
  const value = "base64-" + Buffer.from(JSON.stringify(s.session)).toString("base64url");
  const chunks = value.match(/.{1,3180}/g);
  const cookie = chunks.length === 1 ? `sb-${ref}-auth-token=${value}` : chunks.map((c, i) => `sb-${ref}-auth-token.${i}=${c}`).join("; ");

  // 650 jobs; the user has scored 600 of them. One scored job is made very old and marked applied.
  const fixtures = await createFixtureJobs(admin, SCORED + 50);
  const scored = fixtures.slice(0, SCORED);
  const now = new Date().toISOString();
  for (let i = 0; i < scored.length; i += 200) {
    const { error } = await admin.from("user_jobs").insert(
      scored.slice(i, i + 200).map((f) => ({ user_id: userId, job_id: f.id, score: 6, fit_notes: "scale test", scored_at: now })),
    );
    if (error) throw new Error(`insert user_jobs: ${error.message}`);
  }
  const old = scored[0];
  await admin.from("jobs").update({ first_seen: "2020-01-01T00:00:00Z" }).eq("id", old.id);
  await admin.from("user_jobs").update({ status: "applied", score: 9 }).eq("user_id", userId).eq("job_id", old.id);
  const scoredSet = new Set(scored.map((f) => f.id));
  const { count: openJobs } = await admin.from("jobs").select("id", { count: "exact", head: true }).is("closed_at", null);
  console.log(`App: ${BASE}   open jobs: ${openJobs}, scored by this user: ${SCORED}\n`);

  console.log("MCP with hundreds of scored jobs");
  const fresh = await call(token, "list_new_jobs", { limit: 50 });
  check("list_new_jobs works", fresh.status === 200 && !fresh.isError && fresh.data?.jobs?.length > 0, fresh.text?.slice(0, 120));
  check("list_new_jobs skips every scored job", (fresh.data?.jobs ?? []).every((j) => !scoredSet.has(j.id)));
  check("total_unscored excludes the scored jobs", fresh.data?.total_unscored === openJobs - SCORED, `${fresh.data?.total_unscored} vs ${openJobs - SCORED}`);
  const unscored = await call(token, "search_jobs", { scored: false, limit: 50 });
  check("search_jobs scored=false works and skips scored jobs", !unscored.isError && unscored.data?.jobs?.length > 0 && unscored.data.jobs.every((j) => !scoredSet.has(j.id)), unscored.text?.slice(0, 120));
  const good = await call(token, "search_jobs", { min_score: 6, limit: 50 });
  check("search_jobs min_score over 1000+ rows works", !good.isError && good.data?.jobs?.length === 50 && good.data.jobs.every((j) => scoredSet.has(j.id) && j.my?.score >= 6), good.text?.slice(0, 120));
  const applied = await call(token, "search_jobs", { status: "applied" });
  check("search_jobs finds the old applied job", !applied.isError && applied.data?.jobs?.length === 1 && applied.data.jobs[0].id === old.id);
  const byText = await call(token, "search_jobs", { scored: true, query: old.title.replace("[TEST] ", ""), limit: 5 });
  check("search_jobs text filter + scored works", !byText.isError && byText.data?.jobs?.some((j) => j.id === old.id), byText.text?.slice(0, 120));

  console.log("\nJobs page with more jobs than one page");
  const page = await fetch(`${BASE}/dashboard/jobs`, { headers: { cookie } });
  const html = await page.text();
  check("jobs page loads", page.status === 200);
  check("user's old applied job still listed", jobIdsIn(html).includes(old.id));
  const byStatus = await (await fetch(`${BASE}/dashboard/jobs?status=applied`, { headers: { cookie } })).text();
  check("status filter finds the old applied job", jobIdsIn(byStatus).includes(old.id));
  const top = await (await fetch(`${BASE}/dashboard/jobs?min_score=9`, { headers: { cookie } })).text();
  check("min score 9 finds it (highest score)", jobIdsIn(top)[0] === old.id);
} catch (err) {
  failed++;
  console.error("\nUnexpected error:", err instanceof Error ? err.message : err);
} finally {
  if (userId) await admin.auth.admin.deleteUser(userId);
  const removed = await deleteFixtureJobs(admin);
  console.log(`\nCleanup: removed ${removed} test jobs, deleted the test user`);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
