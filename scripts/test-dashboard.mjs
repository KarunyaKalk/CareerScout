// Functional test for the jobs dashboard, application tracker, profile and
// connector UI. Calls the real Server Actions over HTTP (the same way the
// browser does) with real session cookies, and checks results in Supabase and
// through the MCP endpoint.
//
// Usage: npm run build && npm run test:dashboard -- [baseUrl]   (default http://localhost:3000)
// Needs .next/server/server-reference-manifest.json from the same build that
// serves baseUrl (run `next start` from this checkout). Creates two temporary
// users and deletes them afterwards. Never prints keys, tokens or cookies.

import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
const { encodeReply } = require("next/dist/compiled/react-server-dom-turbopack/client.node");

// ------------------------------------------------------------------ setup
function loadEnv(path) {
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
}
loadEnv(".env.local");
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  console.error("Missing Supabase env vars (.env.local).");
  process.exit(2);
}
const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8"));
const ACTIONS = {};
for (const [id, entry] of Object.entries(manifest.node ?? {})) ACTIONS[entry.exportedName] = id;

let passed = 0;
let failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? `  -> ${String(detail).slice(0, 300)}` : ""}`);
  }
}

async function createUser(tag) {
  const email = `careerscout-ui-test-${tag}-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`createUser: ${error.message}`);
  const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await anon.auth.signInWithPassword({ email, password });
  if (e2) throw new Error(`signIn: ${e2.message}`);
  // Same cookie format as @supabase/ssr (base64url JSON, chunked at 3180 chars).
  const ref = new URL(SUPABASE_URL).hostname.split(".")[0];
  const value = "base64-" + Buffer.from(JSON.stringify(s.session)).toString("base64url");
  const chunks = value.match(/.{1,3180}/g);
  const cookie =
    chunks.length === 1
      ? `sb-${ref}-auth-token=${value}`
      : chunks.map((c, i) => `sb-${ref}-auth-token.${i}=${c}`).join("; ");
  return { id: data.user.id, email, cookie };
}

async function page(path, cookie) {
  const res = await fetch(BASE + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
  return { status: res.status, html: await res.text(), location: res.headers.get("location") };
}

const jobIdsIn = (html) => [...html.matchAll(/data-job-id="([0-9a-f-]{36})"/g)].map((m) => m[1]);

// Calls a Server Action exactly like the Next.js client router does.
async function action(name, pagePath, args, cookie) {
  const id = ACTIONS[name];
  if (!id) throw new Error(`Action ${name} not found in manifest`);
  const body = await encodeReply(args);
  const headers = { Accept: "text/x-component", "Next-Action": id, Origin: BASE };
  if (typeof body === "string") headers["Content-Type"] = "text/plain;charset=UTF-8";
  if (cookie) headers.cookie = cookie;
  const res = await fetch(BASE + pagePath, { method: "POST", headers, body, redirect: "manual" });
  return { status: res.status, text: await res.text() };
}

async function mcp(token, name, args = {}) {
  const res = await fetch(`${BASE}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  if (res.status !== 200) return { status: res.status };
  const body = await res.json();
  return { status: 200, data: body.result?.structuredContent, isError: body.result?.isError };
}

const myRow = async (userId, jobId) =>
  (await admin.from("user_jobs").select("score, fit_notes, cover_note, status, user_note").eq("user_id", userId).eq("job_id", jobId).maybeSingle()).data;

// ------------------------------------------------------------------ tests
const users = [];
try {
  console.log(`App: ${BASE}  (actions found: ${Object.keys(ACTIONS).length})\n`);
  const A = await createUser("a");
  const B = await createUser("b");
  users.push(A, B);

  const { data: allJobs } = await admin.from("jobs").select("id, title, location, posted_date, first_seen, source");
  const demo = allJobs.filter((j) => j.source === "demo_seed").sort((a, b) => a.title.localeCompare(b.title));
  const [j1, j2, j3] = demo;

  console.log("Pages (empty state, new user)");
  {
    const jobs = await page("/dashboard/jobs", A.cookie);
    check("jobs page renders all jobs", jobs.status === 200 && jobIdsIn(jobs.html).length === allJobs.length, `${jobs.status} ${jobIdsIn(jobs.html).length}`);
    check("demo jobs labelled 'Fictional demo'", (jobs.html.match(/Fictional demo/g) ?? []).length >= demo.length);
    check("demo data banner shown", jobs.html.includes("fictional demo data"));
    check("unscored prompt shown", jobs.html.includes("been scored yet"));
    const tracker = await page("/dashboard/tracker", A.cookie);
    check("tracker empty state", tracker.status === 200 && tracker.html.includes("Nothing to track yet"));
    const dash = await page("/dashboard", A.cookie);
    check("dashboard shows stats + empty top matches", dash.html.includes("Jobs available") && dash.html.includes("No scored jobs yet"));
    for (const p of ["/dashboard/jobs", "/dashboard/tracker"]) {
      const anon = await page(p);
      check(`${p} redirects when signed out`, anon.status === 307 && anon.location?.includes("/login"));
    }
    const nav = dash.html;
    check("nav has all 5 sections", ["Dashboard", "Profile", "Jobs", "Application Tracker", "Connect Claude"].every((l) => nav.includes(`>${l}</a>`)));
  }

  console.log("\nConnector UI actions (Phase 3) + MCP scoring");
  let token;
  {
    const r = await action("createCredential", "/dashboard/connect", [{}, new FormData()], A.cookie);
    token = /csk_[A-Za-z0-9_-]{40,}/.exec(r.text)?.[0];
    check("createCredential returns a one-time token", r.status === 200 && !!token);
    const { data: creds } = await admin.from("connector_credentials").select("token_hash").eq("user_id", A.id);
    check("only the hash is stored", creds?.length === 1 && /^[0-9a-f]{64}$/.test(creds[0].token_hash) && !r.text.includes(creds[0].token_hash));
    const connect = await page("/dashboard/connect", A.cookie);
    check("token not shown again on reload", !connect.html.includes(token) && connect.html.includes("Revoke"));

    const s = await mcp(token, "submit_scores", {
      scores: [
        { job_id: j1.id, score: 9, fit_notes: "Claude fit note one.", cover_note: "Claude cover note one." },
        { job_id: j2.id, score: 6, fit_notes: "Claude fit note two." },
        { job_id: j3.id, score: 3, fit_notes: "Claude fit note three." },
      ],
    });
    check("Claude scores 3 jobs via MCP", s.data?.saved === 3);
  }

  console.log("\nJobs dashboard: display, filters, sorting");
  {
    const rel = await page("/dashboard/jobs", A.cookie);
    const ids = jobIdsIn(rel.html);
    check("relevance sort: 9, 6, 3 first", ids[0] === j1.id && ids[1] === j2.id && ids[2] === j3.id, ids.slice(0, 3).join(","));
    check("Claude fit notes displayed", rel.html.includes("Claude fit note one."));
    check("posted date + source + apply link shown", rel.html.includes("Demo data") && rel.html.includes(j1.id) && rel.html.includes("example.com/demo"));

    const min6 = jobIdsIn((await page("/dashboard/jobs?min_score=6", A.cookie)).html);
    check("filter min_score=6 -> 2 jobs", min6.length === 2 && min6.includes(j1.id) && min6.includes(j2.id));

    const engineers = allJobs.filter((j) => /engineer/i.test(j.title)).length;
    const role = jobIdsIn((await page("/dashboard/jobs?role=engineer", A.cookie)).html);
    check(`filter role=engineer -> ${engineers}`, role.length === engineers, role.length);

    const blr = allJobs.filter((j) => /bengaluru/i.test(j.location ?? "")).length;
    const loc = jobIdsIn((await page("/dashboard/jobs?location=Bengaluru", A.cookie)).html);
    check(`filter location=Bengaluru -> ${blr}`, loc.length === blr, loc.length);

    const recent = jobIdsIn((await page("/dashboard/jobs?sort=recent", A.cookie)).html);
    const ts = (j) => Date.parse(j.posted_date ? `${j.posted_date}T00:00:00Z` : j.first_seen);
    const maxTs = Math.max(...allJobs.map(ts));
    const firstJob = allJobs.find((j) => j.id === recent[0]);
    check("sort=recent puts newest posting first", firstJob && ts(firstJob) === maxTs);

    const none = await page("/dashboard/jobs?role=zzzz-no-such-role", A.cookie);
    check("no-results empty state", jobIdsIn(none.html).length === 0 && none.html.includes("No jobs match these filters"));
    const junk = await page("/dashboard/jobs?min_score=abc&status=hired&role=%25%27),(", A.cookie);
    check("malformed filter params handled safely", junk.status === 200);
  }

  console.log("\nEditing notes (Server Action) persists and reaches MCP");
  {
    const r = await action("saveJobNotes", "/dashboard/jobs", [j1.id, { fit_notes: "Edited by user.", cover_note: "Edited cover.", user_note: "Referral from Asha." }], A.cookie);
    check("saveJobNotes returns ok", r.text.includes('"ok":true'), r.text.slice(-200));
    const row = await myRow(A.id, j1.id);
    check("notes persisted in Supabase", row.fit_notes === "Edited by user." && row.cover_note === "Edited cover." && row.user_note === "Referral from Asha." && row.score === 9);
    const viaMcp = await mcp(token, "search_jobs", { min_score: 9 });
    check("MCP sees user's edits", viaMcp.data?.jobs?.[0]?.my?.fit_notes === "Edited by user.");
    const page1 = await page("/dashboard/jobs", A.cookie);
    check("jobs page shows edited notes", page1.html.includes("Edited by user.") && !page1.html.includes("Claude fit note one."));

    await action("saveJobNotes", "/dashboard/jobs", [j2.id, { fit_notes: "", cover_note: "", user_note: "" }], A.cookie);
    const cleared = await myRow(A.id, j2.id);
    check("clearing a note stores null", cleared.fit_notes === null && cleared.score === 6);

    const tooLong = await action("saveJobNotes", "/dashboard/jobs", [j1.id, { fit_notes: "x".repeat(10001), cover_note: "", user_note: "" }], A.cookie);
    check("over-long note rejected", tooLong.text.includes('"ok":false') && (await myRow(A.id, j1.id)).fit_notes === "Edited by user.");
    const badId = await action("saveJobNotes", "/dashboard/jobs", ["not-a-uuid", { fit_notes: "x", cover_note: "", user_note: "" }], A.cookie);
    check("invalid job id rejected", badId.text.includes('"ok":false'));
    const ghost = await action("saveJobNotes", "/dashboard/jobs", [randomUUID(), { fit_notes: "x", cover_note: "", user_note: "" }], A.cookie);
    check("unknown job rejected", ghost.text.includes("no longer exists"));
  }

  console.log("\nApplication tracker (status changes)");
  {
    const r = await action("updateApplicationStatus", "/dashboard/tracker", [j1.id, "applied"], A.cookie);
    check("updateApplicationStatus returns ok", r.text.includes('"ok":true'));
    check("status persisted", (await myRow(A.id, j1.id)).status === "applied");
    const r2 = await action("updateApplicationStatus", "/dashboard/jobs", [demo[5].id, "shortlisted"], A.cookie);
    check("shortlisting an unscored job creates a row", r2.text.includes('"ok":true') && (await myRow(A.id, demo[5].id))?.status === "shortlisted");

    const tracker = await page("/dashboard/tracker", A.cookie);
    const trackerIds = jobIdsIn(tracker.html);
    check("tracker shows all 4 tracked jobs", trackerIds.length === 4 && [j1, j2, j3, demo[5]].every((j) => trackerIds.includes(j.id)), trackerIds.length);
    const statusFiltered = jobIdsIn((await page("/dashboard/jobs?status=applied", A.cookie)).html);
    check("jobs filter status=applied -> 1", statusFiltered.length === 1 && statusFiltered[0] === j1.id);
    const viaMcp = await mcp(token, "search_jobs", { status: "applied" });
    check("MCP sees status change", viaMcp.data?.returned === 1);

    for (const s of ["new", "shortlisted", "applied", "interview", "offer", "rejected", "archived"]) {
      await action("updateApplicationStatus", "/dashboard/tracker", [j3.id, s], A.cookie);
    }
    check("all 7 statuses accepted", (await myRow(A.id, j3.id)).status === "archived");
    const bad = await action("updateApplicationStatus", "/dashboard/tracker", [j1.id, "hired"], A.cookie);
    check("invalid status rejected", bad.text.includes('"ok":false') && (await myRow(A.id, j1.id)).status === "applied");

    const dash = await page("/dashboard", A.cookie);
    check("dashboard top matches lists scored jobs", dash.html.includes(j1.title) && !dash.html.includes("No scored jobs yet"));
  }

  console.log("\nIsolation and auth");
  {
    const bJobs = await page("/dashboard/jobs", B.cookie);
    check("B does not see A's notes", !bJobs.html.includes("Edited by user.") && !bJobs.html.includes("Referral from Asha."));
    check("B sees A's jobs as unscored", jobIdsIn((await page("/dashboard/jobs?min_score=1", B.cookie)).html).length === 0);
    check("B's tracker is empty", (await page("/dashboard/tracker", B.cookie)).html.includes("Nothing to track yet"));
    await action("updateApplicationStatus", "/dashboard/tracker", [j1.id, "rejected"], B.cookie);
    await action("saveJobNotes", "/dashboard/jobs", [j1.id, { fit_notes: "B wrote this", cover_note: "", user_note: "" }], B.cookie);
    const aRow = await myRow(A.id, j1.id);
    const bRow = await myRow(B.id, j1.id);
    check("B's changes go to B's row only", aRow.status === "applied" && aRow.fit_notes === "Edited by user." && bRow?.status === "rejected" && bRow.fit_notes === "B wrote this");

    const anon = await action("updateApplicationStatus", "/dashboard/tracker", [j1.id, "offer"], null);
    check("signed-out action call changes nothing", !anon.text.includes('"ok":true') && (await myRow(A.id, j1.id)).status === "applied");
  }

  console.log("\nProfile form (Phase 3 Server Action)");
  {
    const fd = new FormData();
    fd.set("target_roles", "Software Engineer, Data Analyst, software engineer");
    fd.set("locations", "Bengaluru\nRemote");
    fd.set("grad_year", "2025");
    fd.set("skills", "SQL, React");
    fd.set("resume_summary", "Final-year CS student.");
    const r = await action("saveProfile", "/dashboard/profile", [{}, fd], A.cookie);
    check("saveProfile returns success", r.text.includes('"status":"success"'));
    const { data: p } = await admin.from("profiles").select("*").eq("user_id", A.id).single();
    check("profile persisted (lists parsed, de-duplicated)", p.target_roles.join("|") === "Software Engineer|Data Analyst" && p.locations.join("|") === "Bengaluru|Remote" && p.grad_year === 2025);
    const page1 = await page("/dashboard/profile", A.cookie);
    check("profile page shows saved values", page1.html.includes("Final-year CS student.") && page1.html.includes("SQL, React"));
    const viaMcp = await mcp(token, "get_profile");
    check("MCP get_profile sees web edits", viaMcp.data?.profile?.resume_summary === "Final-year CS student.");
    const bad = new FormData();
    bad.set("grad_year", "1800");
    const r2 = await action("saveProfile", "/dashboard/profile", [{}, bad], A.cookie);
    const { data: p2 } = await admin.from("profiles").select("grad_year").eq("user_id", A.id).single();
    check("invalid grad_year shows error, not saved", r2.text.includes('"status":"error"') && p2.grad_year === 2025);
  }

  console.log("\nRevoke credential (Phase 3 Server Action)");
  {
    const { data: cred } = await admin.from("connector_credentials").select("id").eq("user_id", A.id).single();
    const fdB = new FormData();
    fdB.set("id", cred.id);
    await action("revokeCredential", "/dashboard/connect", [fdB], B.cookie);
    check("B cannot revoke A's credential", (await mcp(token, "get_profile")).status === 200);
    await action("revokeCredential", "/dashboard/connect", [fdB], A.cookie);
    check("A revokes -> MCP returns 401", (await mcp(token, "get_profile")).status === 401);
    const connect = await page("/dashboard/connect", A.cookie);
    check("revoked credential shown as revoked", connect.html.includes("Revoked "));
  }
} catch (err) {
  failed++;
  console.error("\nUnexpected error:", err instanceof Error ? err.message : err);
} finally {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
  if (users.length) {
    const ids = users.map((u) => u.id);
    const { count } = await admin.from("user_jobs").select("job_id", { count: "exact", head: true }).in("user_id", ids);
    console.log(`\nCleanup: deleted ${users.length} test users (remaining user_jobs rows: ${count ?? "?"})`);
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
