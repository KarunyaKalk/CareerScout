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
import { createFixtureJobs, deleteFixtureJobs } from "./fixtures.mjs";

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

const ACTIONS = {};
const IS_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE);
if (IS_LOCAL) {
  const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8"));
  for (const [id, entry] of Object.entries(manifest.node ?? {})) ACTIONS[entry.exportedName] = id;
}

// A deployed build has its own action ids: read them from the client chunks the
// pages load (createServerReference("<id>", ..., "<exportName>")).
async function discoverLiveActions(cookie) {
  const chunks = new Set();
  for (const path of ["/login", "/signup", "/dashboard", "/dashboard/jobs", "/dashboard/tracker", "/dashboard/profile", "/dashboard/connect"]) {
    // Signed-in visitors are redirected away from /login and /signup, so read those signed out.
    const signedOut = path === "/login" || path === "/signup";
    const html = await (await fetch(BASE + path, { headers: signedOut ? {} : { cookie } })).text();
    for (const m of html.matchAll(/\/_next\/static\/[^"'\s]+?\.js/g)) chunks.add(m[0]);
    // login/signup actions are passed from the server page as a prop, so their id is only in
    // the page's RSC payload (each of these pages has exactly one action).
    const propAction = signedOut && /\\?"id\\?":\\?"([0-9a-f]{40,})\\?",\\?"bound\\?":null/.exec(html);
    if (propAction) ACTIONS[path.slice(1)] = propAction[1];
  }
  for (const src of chunks) {
    const js = await (await fetch(BASE + src)).text();
    for (const m of js.matchAll(/createServerReference\)?\("([0-9a-f]{40,})",[^)]*?"(\w+)"\)/g)) ACTIONS[m[2]] = m[1];
  }
}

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
  return { status: res.status, text: await res.text(), redirect: res.headers.get("x-action-redirect") ?? res.headers.get("location") };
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
  const A = await createUser("a");
  const B = await createUser("b");
  users.push(A, B);
  if (!IS_LOCAL) await discoverLiveActions(A.cookie);
  console.log(`App: ${BASE}  (actions found: ${Object.keys(ACTIONS).length})\n`);

  // Our own temporary jobs, so the suite doesn't depend on collected listings.
  const fixtures = await createFixtureJobs(admin, 6);
  const { data: allJobs } = await admin.from("jobs").select("id, title, location, posted_date, first_seen, source");
  // The Connect page counts open jobs only (closed jobs can't be scored any more).
  const { count: openJobCount } = await admin.from("jobs").select("id", { count: "exact", head: true }).is("closed_at", null);
  const [j1, j2, j3] = fixtures;

  console.log("Pages (empty state, new user)");
  {
    const jobs = await page("/dashboard/jobs", A.cookie);
    check("jobs page renders all jobs", jobs.status === 200 && jobIdsIn(jobs.html).length === allJobs.length, `${jobs.status} ${jobIdsIn(jobs.html).length}`);
    check("test jobs listed", fixtures.every((f) => jobIdsIn(jobs.html).includes(f.id)));
    const hasDemo = allJobs.some((j) => j.source === "demo_seed");
    check("demo banner only when demo jobs exist", jobs.html.includes("fictional demo data") === hasDemo);
    check("unscored banner with copyable prompt", jobs.html.includes("scored yet.") && jobs.html.includes("Copy prompt for Claude"));
    const guide = await page("/dashboard/connect", A.cookie);
    check(
      "connect guide shows progress + prompt",
      guide.status === 200 && guide.html.includes("Your progress") && guide.html.includes(`0 of ${openJobCount} jobs scored`) &&
        guide.html.includes("list_new_jobs with limit 50"),
    );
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
    const guide = await page("/dashboard/connect", A.cookie);
    check("connect guide counts scored jobs", guide.html.includes(`3 of ${openJobCount} jobs scored`) && guide.html.includes("Send the step 5 message again"));
    check("Claude fit notes displayed", rel.html.includes("Claude fit note one."));
    check("apply link + Apply now button shown", rel.html.includes(j1.apply_link) && rel.html.includes("Apply now"));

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

    const keep = { fit_notes: "", cover_note: "", user_note: "" };
    await action("saveJobNotes", "/dashboard/jobs", [j2.id, { ...keep, score: 3 }], A.cookie);
    check("user can change the score", (await myRow(A.id, j2.id)).score === 3);
    const badScore = await action("saveJobNotes", "/dashboard/jobs", [j2.id, { ...keep, score: 11 }], A.cookie);
    check("score outside 1-10 rejected", badScore.text.includes('"ok":false') && (await myRow(A.id, j2.id)).score === 3);
    await action("saveJobNotes", "/dashboard/jobs", [j2.id, { ...keep, score: null }], A.cookie);
    check("user can clear the score", (await myRow(A.id, j2.id)).score === null);
    await action("saveJobNotes", "/dashboard/jobs", [j2.id, { ...keep, score: 6 }], A.cookie); // restore for later checks
  }

  console.log("\nApplication tracker (status changes)");
  {
    const r = await action("updateApplicationStatus", "/dashboard/tracker", [j1.id, "applied"], A.cookie);
    check("updateApplicationStatus returns ok", r.text.includes('"ok":true'));
    check("status persisted", (await myRow(A.id, j1.id)).status === "applied");
    const r2 = await action("updateApplicationStatus", "/dashboard/jobs", [fixtures[5].id, "shortlisted"], A.cookie);
    check("shortlisting an unscored job creates a row", r2.text.includes('"ok":true') && (await myRow(A.id, fixtures[5].id))?.status === "shortlisted");

    const tracker = await page("/dashboard/tracker", A.cookie);
    const trackerIds = jobIdsIn(tracker.html);
    check("tracker shows all 4 tracked jobs", trackerIds.length === 4 && [j1, j2, j3, fixtures[5]].every((j) => trackerIds.includes(j.id)), trackerIds.length);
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

  console.log("\nClosed postings: kept until the user says they applied, then History");
  {
    const [c1, c2] = [fixtures[3], fixtures[4]];
    await admin.from("jobs").update({ closed_at: new Date().toISOString(), closed_reason: "delisted" }).in("id", [c1.id, c2.id]);
    const list = await page("/dashboard/jobs", A.cookie);
    const ids = jobIdsIn(list.html);
    check("closed jobs still listed (not deleted)", ids.includes(c1.id) && ids.includes(c2.id));
    check("closed jobs listed after open ones", ids.indexOf(c1.id) > ids.indexOf(fixtures[0].id));
    check("asks 'Have you applied to it?'", list.html.includes("Have you applied to it?") && list.html.includes("Posting closed"));
    check("banner: nothing removed until you say you applied", list.html.includes("Nothing is removed until you tell us you applied."));
    const closedView = jobIdsIn((await page("/dashboard/jobs?view=closed", A.cookie)).html);
    check("closed tab lists them", closedView.includes(c1.id) && closedView.includes(c2.id) && !closedView.includes(fixtures[0].id));

    const no = await action("answerClosedJob", "/dashboard/jobs", [c1.id, "not_applied"], A.cookie);
    const noRow = await myRow(A.id, c1.id);
    check("answer 'no' saved, status unchanged", no.text.includes('"ok":true') && noRow?.status === "new");
    const afterNo = await page("/dashboard/jobs", A.cookie);
    check("'no' keeps the job in the list", jobIdsIn(afterNo.html).includes(c1.id));
    check("'no' stops asking", !jobIdsIn((await page("/dashboard/jobs?view=closed", A.cookie)).html).includes(c1.id));

    const yes = await action("answerClosedJob", "/dashboard/jobs", [c2.id, "applied"], A.cookie);
    check("answer 'yes' marks it applied", yes.text.includes('"ok":true') && (await myRow(A.id, c2.id))?.status === "applied");
    check("'yes' moves it out of the list", !jobIdsIn((await page("/dashboard/jobs", A.cookie)).html).includes(c2.id));
    const history = await page("/dashboard/jobs?view=history", A.cookie);
    check("'yes' keeps it in History", jobIdsIn(history.html).includes(c2.id) && history.html.includes("In History"));
    check("job row still stored", (await admin.from("jobs").select("id").eq("id", c2.id)).data?.length === 1);

    // Later stages are kept when answering yes.
    await action("updateApplicationStatus", "/dashboard/jobs", [c1.id, "interview"], A.cookie);
    await action("answerClosedJob", "/dashboard/jobs", [c1.id, "applied"], A.cookie);
    check("'yes' keeps a later stage (interview)", (await myRow(A.id, c1.id))?.status === "interview");

    const bad = await action("answerClosedJob", "/dashboard/jobs", [c1.id, "maybe"], A.cookie);
    check("invalid answer rejected", bad.text.includes('"ok":false'));
    const bJobs = await page("/dashboard/jobs", B.cookie);
    check("other users still asked (answers are per user)", jobIdsIn(bJobs.html).includes(c2.id) && bJobs.html.includes("Have you applied to it?"));

    const undo = await action("answerClosedJob", "/dashboard/jobs", [c2.id, null], A.cookie);
    check("undo returns it from History", undo.text.includes('"ok":true') && jobIdsIn((await page("/dashboard/jobs", A.cookie)).html).includes(c2.id));

    const fresh = await mcp(token, "list_new_jobs", { limit: 50 });
    const freshIds = (fresh.data?.jobs ?? []).map((j) => j.id);
    check("MCP list_new_jobs skips closed postings", fresh.status === 200 && !freshIds.includes(c1.id) && !freshIds.includes(c2.id) && freshIds.includes(fixtures[5].id));
    // Leave both open and out of History so later sections see every fixture job.
    await action("answerClosedJob", "/dashboard/jobs", [c1.id, null], A.cookie);
    await admin.from("jobs").update({ closed_at: null, closed_reason: null }).in("id", [c1.id, c2.id]);
  }

  console.log("\nSpeed: descriptions load on demand");
  {
    const list = await page("/dashboard/jobs", A.cookie);
    check("job descriptions not sent with the list", !list.html.includes("Temporary job created by the CareerScout test suite"));
    const d = await action("loadJobDescription", "/dashboard/jobs", [fixtures[0].id], A.cookie);
    check("description loads when Details opens", d.text.includes("Temporary job created by the CareerScout test suite"));
    const badId = await action("loadJobDescription", "/dashboard/jobs", ["not-a-uuid"], A.cookie);
    check("invalid job id rejected", badId.text.includes('"ok":false'));
    const anonDesc = await action("loadJobDescription", "/dashboard/jobs", [fixtures[0].id]);
    check("signed-out description request refused", !anonDesc.text.includes("Temporary job created by the CareerScout test suite"));
    const resumeView = await page("/dashboard/jobs?resume=all", A.cookie);
    check("resume filter page still renders", resumeView.status === 200);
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

  console.log("\nResumes (upload, limit, edit, filter, MCP, isolation)");
  {
    const file = (name, content, type) => new File([content], name, { type });
    const upload = (f, cookie = A.cookie) => {
      const fd = new FormData();
      fd.set("resume", f);
      return action("uploadResume", "/dashboard/profile", [{}, fd], cookie);
    };
    const mine = async (userId) =>
      (await admin.from("resumes").select("id, file_name, skills, tracks, content").eq("user_id", userId).order("created_at")).data ?? [];

    const pdf = await upload(file("karan-resume.pdf", readFileSync("scripts/fixtures/resume.pdf"), "application/pdf"));
    check("PDF upload succeeds", pdf.text.includes('"status":"success"'), pdf.text.slice(-300));
    const txt = await upload(file("pm-resume.txt", "Aspiring Associate Product Manager. Wrote PRDs, ran user interviews and A/B testing with Mixpanel. SQL, Jira.", "text/plain"));
    check("text upload succeeds", txt.text.includes('"status":"success"'), txt.text.slice(-300));
    let rs = await mine(A.id);
    const [r1, r2] = rs;
    check("PDF text extracted", rs.length === 2 && r1.content.includes("Karan Sharma"));
    check("skills detected from PDF", ["Java", "React", "Node.js", "SQL", "Docker"].every((s) => r1.skills.includes(s)), r1?.skills?.join());
    check("job areas detected", r1.tracks.includes("software") && r2.tracks.includes("product"), `${r1.tracks} / ${r2.tracks}`);

    const docx = await upload(file("resume.docx", "PK fake word file content here, long enough", "application/octet-stream"));
    check("unsupported file type rejected", docx.text.includes("Upload a PDF"));
    const fakePdf = await upload(file("broken.pdf", "%PDF-1.4 not really a pdf", "application/pdf"));
    check("corrupt PDF rejected cleanly", fakePdf.text.includes('"status":"error"'));
    const third = await upload(file("third.txt", "Software engineer intern. Python, Django, PostgreSQL, Docker, AWS, Git.", "text/plain"));
    const fourth = await upload(file("fourth.txt", "Data analyst. Python, Pandas, SQL, Tableau, Power BI, Excel.", "text/plain"));
    check("3 resumes allowed, 4th rejected", third.text.includes('"status":"success"') && fourth.text.includes("at most 3") && (await mine(A.id)).length === 3);
    const { error: dbLimit } = await admin.from("resumes").insert({ user_id: A.id, file_name: "x.txt", content: "x" });
    check("database also enforces the 3-resume limit", dbLimit?.message?.includes("at most 3"), dbLimit?.message);

    const profilePage = await page("/dashboard/profile", A.cookie);
    check("profile page lists resumes + skills", profilePage.html.includes("karan-resume.pdf") && profilePage.html.includes("Node.js"));
    check("B can't see A's resumes", !(await page("/dashboard/profile", B.cookie)).html.includes("karan-resume.pdf"));

    // Resume filter on the jobs page (fixture jobs are track=software and mention React, Node.js, SQL).
    const byPdf = await page(`/dashboard/jobs?resume=${r1.id}`, A.cookie);
    check("resume filter keeps matching jobs + shows match chips", fixtures.every((f) => jobIdsIn(byPdf.html).includes(f.id)) && byPdf.html.includes("Resume match:"));
    const save = await action("saveResumeFilters", "/dashboard/profile", [r2.id, ["Figma"], ["design"]], A.cookie);
    check("editing detected skills/areas saves", save.text.includes('"ok":true') && (await mine(A.id))[1].tracks.join() === "design");
    const byDesign = await page(`/dashboard/jobs?resume=${r2.id}`, A.cookie);
    check("edited resume filters out non-matching jobs", !fixtures.some((f) => jobIdsIn(byDesign.html).includes(f.id)));
    const badEdit = await action("saveResumeFilters", "/dashboard/profile", [r2.id, ["x"], ["astrology"]], A.cookie);
    check("invalid job area rejected", badEdit.text.includes('"ok":false') && (await mine(A.id))[1].tracks.join() === "design");
    const mktEdit = await action("saveResumeFilters", "/dashboard/profile", [r2.id, ["Figma", "SEO"], ["design", "marketing"]], A.cookie);
    check("marketing job area accepted", mktEdit.text.includes('"ok":true') && (await mine(A.id))[1].tracks.join() === "design,marketing");
    const byArea = await page("/dashboard/jobs?track=marketing", A.cookie);
    const bySoftware = await page("/dashboard/jobs?track=software", A.cookie);
    // every fixture job is a software job
    check("Job area filter: marketing hides software jobs, software shows them", byArea.status === 200 && byArea.html.includes('name="track"') && !fixtures.some((f) => jobIdsIn(byArea.html).includes(f.id)) && fixtures.every((f) => jobIdsIn(bySoftware.html).includes(f.id)));
    const badArea = await page("/dashboard/jobs?track=astrology", A.cookie);
    check("Job area filter: unknown area ignored", badArea.status === 200 && jobIdsIn(badArea.html).length === allJobs.length);
    const stale = await page(`/dashboard/jobs?resume=${randomUUID()}`, A.cookie);
    check("unknown resume id ignored", stale.status === 200 && jobIdsIn(stale.html).length === allJobs.length);

    const viaMcp = await mcp(token, "get_profile");
    check("MCP get_profile returns resume text + skills", viaMcp.data?.resumes?.length === 3 && viaMcp.data.resumes[0].text.includes("Karan Sharma") && viaMcp.data.resumes[0].skills.includes("Java"));

    await action("deleteResume", "/dashboard/profile", [r1.id], B.cookie);
    await action("saveResumeFilters", "/dashboard/profile", [r1.id, ["hacked"], []], B.cookie);
    rs = await mine(A.id);
    check("B can't delete or edit A's resume", rs.length === 3 && !rs[0].skills.includes("hacked"));
    const del = await action("deleteResume", "/dashboard/profile", [r1.id], A.cookie);
    check("A deletes own resume", del.text.includes('"ok":true') && (await mine(A.id)).length === 2);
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

  console.log("\nSign up (email confirmation off: straight to the dashboard)");
  {
    const signupForm = (email, password) => {
      const fd = new FormData();
      fd.set("email", email);
      fd.set("password", password);
      return [{}, fd];
    };
    const email = `careerscout-ui-test-signup-${randomUUID().slice(0, 8)}@example.com`;
    const ok = await action("signup", "/signup", signupForm(email, randomBytes(12).toString("base64url")));
    const { data: created } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const newUser = created.users.find((u) => u.email === email);
    if (newUser) users.push({ id: newUser.id });
    check("new account is created and sent to the dashboard", Boolean(newUser) && (ok.redirect ?? "").includes("/dashboard"), `${ok.status} ${ok.redirect}`);
    const again = await action("signup", "/signup", signupForm(email, randomBytes(12).toString("base64url")));
    check("same email again -> 'already exists, log in'", again.text.includes("already exists") && !again.redirect);
    const short = await action("signup", "/signup", signupForm(`careerscout-ui-test-x-${randomUUID().slice(0, 8)}@example.com`, "short"));
    check("short password rejected", short.text.includes("at least 8 characters") && !short.redirect);
    const bad = await action("signup", "/signup", signupForm("not-an-email", "longenough123"));
    check("invalid email rejected", bad.text.includes("valid email") && !bad.redirect);
  }
} catch (err) {
  failed++;
  console.error("\nUnexpected error:", err instanceof Error ? err.message : err);
} finally {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
  const removed = await deleteFixtureJobs(admin);
  console.log(`\nCleanup: removed ${removed} test jobs`);
  if (users.length) {
    const ids = users.map((u) => u.id);
    const { count } = await admin.from("user_jobs").select("job_id", { count: "exact", head: true }).in("user_id", ids);
    console.log(`\nCleanup: deleted ${users.length} test users (remaining user_jobs rows: ${count ?? "?"})`);
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
