// Live test of closed/stale job handling: plants 4 temporary jobs, runs a collection via
// POST <baseUrl>/api/refresh, checks that closed postings are MARKED (never deleted),
// then cleans up.
// Run: npm run test:collect -- http://localhost:3000   (needs .env.local with service role key + CRON_SECRET)
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
const a = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const hex = () => randomBytes(32).toString("hex");
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const run = randomBytes(4).toString("hex");
const mk = (name, source, posted, link) => ({ url_fp: hex(), ct_fp: hex(), company: "Closed Test Co", title: `[TEST] ${name} ${run}`, location: "Bengaluru", posted_date: posted, source, apply_link: link, description: "test", track: "software", is_direct_ats: !source.startsWith("himalayas") });
const rows = [
  mk("closed-untracked", "greenhouse:hackerrank", day(5), `https://job-boards.greenhouse.io/hackerrank/jobs/1${run}`),
  mk("closed-shortlisted", "greenhouse:hackerrank", day(5), `https://job-boards.greenhouse.io/hackerrank/jobs/2${run}`),
  mk("aggregator-old", "himalayas:india", day(90), `https://himalayas.app/test/${run}/old`),
  mk("aggregator-fresh", "himalayas:india", day(10), `https://himalayas.app/test/${run}/fresh`),
];
const { data: ins, error } = await a.from("jobs").insert(rows).select("id,title");
if (error) throw error;
const id = (n) => ins.find((r) => r.title.includes(n)).id;
const { data: u } = await a.auth.admin.createUser({ email: `closed-test-${run}@example.com`, password: hex(), email_confirm: true });
await a.from("user_jobs").insert({ user_id: u.user.id, job_id: id("closed-shortlisted"), status: "shortlisted", score: 8 });
const res = await fetch(`${process.argv[2] ?? "http://localhost:3000"}/api/refresh`, { method: "POST", headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
const body = await res.json();
console.log("refresh", res.status, JSON.stringify({ ...body, sources: undefined, result: { ...(body.result ?? {}), sources: undefined } }));
const { data: left } = await a.from("jobs").select("title, closed_at, closed_reason").in("id", ins.map((r) => r.id));
const row = (n) => left.find((r) => r.title.includes(n));
const { data: mine } = await a.from("user_jobs").select("status, score").eq("user_id", u.user.id).eq("job_id", id("closed-shortlisted")).single();
const checks = [
  ["refresh succeeded", res.status === 200 && body.ok === true],
  ["no job deleted (all 4 still stored)", left.length === 4],
  ["delisted board job marked closed", row("closed-untracked")?.closed_reason === "delisted" && Boolean(row("closed-untracked")?.closed_at)],
  ["delisted shortlisted job marked closed, kept", row("closed-shortlisted")?.closed_reason === "delisted"],
  ["user's status + score untouched", mine?.status === "shortlisted" && mine?.score === 8],
  ["60+ day aggregator job marked expired", row("aggregator-old")?.closed_reason === "expired"],
  ["fresh aggregator job still open", row("aggregator-fresh") && row("aggregator-fresh").closed_at === null],
];
// A second run must not touch already-closed jobs again (closed_at stays the first time).
const firstClosedAt = row("closed-untracked")?.closed_at;
const res2 = await fetch(`${process.argv[2] ?? "http://localhost:3000"}/api/refresh`, { method: "POST", headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
const { data: again } = await a.from("jobs").select("title, closed_at").in("id", ins.map((r) => r.id));
checks.push(["second run: closed_at unchanged, nothing deleted", res2.status === 200 && again.length === 4 && again.find((r) => r.title.includes("closed-untracked"))?.closed_at === firstClosedAt]);
for (const [n, ok] of checks) console.log(ok ? "  PASS " : "  FAIL ", n);
const failed = checks.filter(([, ok]) => !ok).length;
await a.from("jobs").delete().in("id", ins.map((r) => r.id));
await a.auth.admin.deleteUser(u.user.id);
const { count } = await a.from("jobs").select("id", { count: "exact", head: true }).like("title", "[TEST]%");
console.log("cleanup: test jobs left =", count);
console.log(`${checks.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
