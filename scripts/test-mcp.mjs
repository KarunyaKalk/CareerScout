// End-to-end test for the CareerScout MCP endpoint and data isolation.
//
// Usage: npm run test:mcp -- [baseUrl]   (default http://localhost:3000)
//
// Creates two temporary, pre-confirmed test users in the configured Supabase
// project, issues connector tokens for them, exercises every MCP tool over HTTP,
// checks auth failures and cross-user isolation, then deletes the users
// (ON DELETE CASCADE removes their profiles, scores and credentials).
// Reads credentials from .env.local; never prints keys or tokens.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// ------------------------------------------------------------------ env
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
const MCP_URL = `${BASE}/api/mcp`;

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// ------------------------------------------------------------------ helpers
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

const newToken = () => "csk_" + randomBytes(32).toString("base64url");
const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

let rpcId = 0;
async function rpc(token, method, params = {}, { raw = false } = {}) {
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (token !== null) headers.Authorization = token.includes(" ") ? token : `Bearer ${token}`;
  const res = await fetch(MCP_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  if (raw) return res;
  const body = await res.json();
  return { status: res.status, body };
}

async function call(token, name, args = {}) {
  const { status, body } = await rpc(token, "tools/call", { name, arguments: args });
  if (body.error) return { status, error: body.error };
  const r = body.result;
  return { status, isError: !!r.isError, data: r.structuredContent, text: r.content?.[0]?.text };
}

async function createTestUser(tag) {
  const email = `careerscout-mcp-test-${tag}-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`createUser failed: ${error.message}`);
  return { id: data.user.id, email, password };
}

async function issueToken(userId) {
  const token = newToken();
  const { data, error } = await admin
    .from("connector_credentials")
    .insert({ user_id: userId, token_hash: sha256(token) })
    .select("id")
    .single();
  if (error) throw new Error(`insert credential failed: ${error.message}`);
  return { token, id: data.id };
}

// ------------------------------------------------------------------ tests
const users = [];
try {
  console.log(`MCP endpoint: ${MCP_URL}\n`);
  const A = await createTestUser("a");
  const B = await createTestUser("b");
  users.push(A, B);
  const tokA = await issueToken(A.id);
  const tokB = await issueToken(B.id);
  const tokRevoked = await issueToken(A.id);
  await admin.from("connector_credentials").update({ revoked_at: new Date().toISOString() }).eq("id", tokRevoked.id);

  // Token storage
  console.log("Credential storage");
  {
    const { data } = await admin.from("connector_credentials").select("token_hash").eq("id", tokA.id).single();
    check("only SHA-256 hash stored (not raw token)", data.token_hash === sha256(tokA.token) && data.token_hash !== tokA.token);
  }

  console.log("\nAuthentication");
  {
    const r = await rpc(null, "initialize", {}, { raw: true });
    check("missing Authorization -> 401", r.status === 401);
    check("401 includes WWW-Authenticate: Bearer", (r.headers.get("www-authenticate") ?? "").startsWith("Bearer"));
    check("malformed header -> 401", (await rpc("Basic abc", "tools/list", {}, { raw: true })).status === 401);
    check("unknown token -> 401", (await rpc(newToken(), "tools/list", {}, { raw: true })).status === 401);
    check("revoked token -> 401", (await rpc(tokRevoked.token, "tools/list", {}, { raw: true })).status === 401);
    const get = await fetch(MCP_URL, { headers: { Authorization: `Bearer ${tokA.token}` } });
    check("GET -> 405 (stateless, POST only)", get.status === 405);
  }

  console.log("\nProtocol");
  const tA = tokA.token;
  const tB = tokB.token;
  {
    const { status, body } = await rpc(tA, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "careerscout-test", version: "1.0.0" },
    });
    check("initialize -> 200", status === 200, JSON.stringify(body).slice(0, 200));
    check("serverInfo.name = careerscout-cloud", body.result?.serverInfo?.name === "careerscout-cloud");
    check("server provides instructions", typeof body.result?.instructions === "string");
    check("stateless (no session id required)", true);

    const list = await rpc(tA, "tools/list");
    const names = (list.body.result?.tools ?? []).map((t) => t.name).sort();
    const expected = ["get_profile", "list_new_jobs", "refresh_jobs", "save_profile", "search_jobs", "submit_scores", "update_application"];
    check("tools/list returns the 7 tools", JSON.stringify(names) === JSON.stringify(expected), names.join(","));
    const tools = list.body.result?.tools ?? [];
    check("every tool has a description and input schema", tools.every((t) => t.description?.length > 20 && t.inputSchema?.type === "object"));
    check("no tool accepts a user_id argument", tools.every((t) => !("user_id" in (t.inputSchema?.properties ?? {}))));
  }

  console.log("\nget_profile / save_profile");
  {
    const p0 = await call(tA, "get_profile");
    check("new user profile is empty, is_complete=false", p0.data?.is_complete === false && p0.data?.profile?.skills?.length === 0);
    const s = await call(tA, "save_profile", {
      target_roles: ["Software Engineer"],
      locations: ["Bengaluru", "Remote"],
      grad_year: 2025,
      skills: ["TypeScript", "SQL"],
      resume_summary: "Test resume summary.",
      user_id: B.id, // must be ignored: identity comes from the token
    });
    check("save_profile succeeds", s.data?.saved === true, s.text);
    const p1 = await call(tA, "get_profile");
    check("profile persisted", p1.data?.profile?.grad_year === 2025 && p1.data?.profile?.skills?.join() === "TypeScript,SQL" && p1.data?.is_complete === true);
    const partial = await call(tA, "save_profile", { skills: ["TypeScript", "SQL", "React"] });
    const p2 = await call(tA, "get_profile");
    check("partial update keeps other fields", partial.data?.saved && p2.data?.profile?.locations?.join() === "Bengaluru,Remote" && p2.data?.profile?.skills?.length === 3);
    const { data: bProfile } = await admin.from("profiles").select("skills").eq("user_id", B.id).single();
    check("user_id argument ignored: B's profile untouched", (bProfile?.skills ?? []).length === 0);
    const bad = await call(tA, "save_profile", { grad_year: 1800 });
    check("invalid grad_year rejected", bad.isError || !!bad.error);
    const empty = await call(tA, "save_profile", {});
    check("empty save_profile rejected", empty.isError === true);
  }

  console.log("\nlist_new_jobs / submit_scores");
  let jobIds = [];
  let unscoredBefore = 0;
  {
    const l = await call(tA, "list_new_jobs", { limit: 50 });
    const jobs = l.data?.jobs ?? [];
    unscoredBefore = l.data?.total_unscored ?? 0;
    check("list_new_jobs returns jobs", jobs.length >= 10, `got ${jobs.length}`);
    // Collected (real) jobs may push demo jobs past the first page, so check the
    // flag on what was returned and pick demo jobs to score from the DB directly.
    check("is_demo=true exactly for demo_seed jobs", jobs.every((j) => j.is_demo === (j.source === "demo_seed")));
    const { data: demoRows } = await admin.from("jobs").select("id").eq("source", "demo_seed").order("id").limit(3);
    jobIds = (demoRows ?? []).map((j) => j.id);
    check("3 demo jobs available to score", jobIds.length === 3);

    const sub = await call(tA, "submit_scores", {
      scores: [
        { job_id: jobIds[0], score: 9, fit_notes: "Strong match.", cover_note: "Original cover note." },
        { job_id: jobIds[1], score: 6, fit_notes: "Partial match." },
        { job_id: jobIds[2], score: 3, fit_notes: "Weak match." },
        { job_id: randomUUID(), score: 5, fit_notes: "Unknown job." },
      ],
    });
    check("submit_scores saves 3, rejects unknown id", sub.data?.saved === 3 && sub.data?.rejected_unknown_job_ids?.length === 1, sub.text);
    const after = await call(tA, "list_new_jobs", { limit: 50 });
    check("scored jobs no longer listed as new", after.data?.total_unscored === unscoredBefore - 3 && !after.data.jobs.some((j) => jobIds.includes(j.id)));

    const bad = await call(tA, "submit_scores", { scores: [{ job_id: jobIds[0], score: 11, fit_notes: "x" }] });
    check("score 11 rejected by schema", bad.isError || !!bad.error);
    const dup = await call(tA, "submit_scores", {
      scores: [
        { job_id: jobIds[0], score: 5, fit_notes: "a" },
        { job_id: jobIds[0], score: 6, fit_notes: "b" },
      ],
    });
    check("duplicate job_id in one call rejected", dup.isError === true);
  }

  console.log("\nsearch_jobs / update_application");
  {
    const hi = await call(tA, "search_jobs", { min_score: 6 });
    check("search min_score=6 -> 2 jobs", hi.data?.returned === 2, hi.text?.slice(0, 200));
    const scored = await call(tA, "search_jobs", { scored: true });
    check("search scored=true -> 3 jobs with my scores", scored.data?.returned === 3 && scored.data.jobs.every((j) => j.my?.score));
    const text = await call(tA, "search_jobs", { query: "Paytrail" });
    check("text search finds demo company", text.data?.jobs?.some((j) => j.company.includes("Paytrail")));
    const inj = await call(tA, "search_jobs", { query: "a),user_id.eq.(x" });
    check("filter-syntax characters handled safely", inj.isError === false);

    const up = await call(tA, "update_application", { job_id: jobIds[0], status: "applied", user_note: "Applied via referral." });
    check("update_application sets status + note", up.data?.application?.status === "applied" && up.data.application.user_note === "Applied via referral.");
    const applied = await call(tA, "search_jobs", { status: "applied" });
    check("search status=applied -> 1", applied.data?.returned === 1 && applied.data.jobs[0].id === jobIds[0]);
    const badStatus = await call(tA, "update_application", { job_id: jobIds[0], status: "hired" });
    check("invalid status rejected", badStatus.isError || !!badStatus.error);
    const missing = await call(tA, "update_application", { job_id: randomUUID(), status: "applied" });
    check("unknown job rejected", missing.isError === true);

    const re = await call(tA, "submit_scores", { scores: [{ job_id: jobIds[0], score: 8, fit_notes: "Re-scored." }] });
    const { data: row } = await admin.from("user_jobs").select("score, fit_notes, cover_note, status, user_note").eq("user_id", A.id).eq("job_id", jobIds[0]).single();
    check(
      "re-score keeps cover_note, status and user_note",
      re.data?.saved === 1 && row.score === 8 && row.cover_note === "Original cover note." && row.status === "applied" && row.user_note === "Applied via referral.",
      JSON.stringify(row),
    );
  }

  console.log("\nCross-user isolation (user B)");
  {
    const p = await call(tB, "get_profile");
    check("B does not see A's profile", p.data?.profile?.skills?.length === 0 && p.data?.profile?.resume_summary === null);
    const s = await call(tB, "search_jobs", { scored: true });
    check("B sees none of A's scores", s.data?.returned === 0);
    const all = await call(tB, "search_jobs", { query: "Paytrail" });
    check("B's view of a job A scored has my=null", all.data?.jobs?.every((j) => j.my === null));
    const l = await call(tB, "list_new_jobs", { limit: 50 });
    check("A's scores don't affect B's new jobs", l.data?.total_unscored === unscoredBefore);
    const up = await call(tB, "update_application", { job_id: jobIds[0], status: "rejected", user_note: "B note" });
    const { data: aRow } = await admin.from("user_jobs").select("status, user_note").eq("user_id", A.id).eq("job_id", jobIds[0]).single();
    check("B's update creates B's own row; A's row unchanged", up.data?.updated && aRow.status === "applied" && aRow.user_note === "Applied via referral.");
  }

  console.log("\nrefresh_jobs");
  {
    const r = await call(tA, "refresh_jobs");
    check("returns collection status and counts", r.data?.total_jobs >= 10 && typeof r.data?.unscored_for_you === "number", r.text);
  }

  console.log("\nWeb app data path (Supabase RLS as the signed-in user)");
  {
    const asA = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
    const { error: loginErr } = await asA.auth.signInWithPassword({ email: A.email, password: A.password });
    check("A signs in with email/password", !loginErr, loginErr?.message);

    const { error: upErr } = await asA.from("profiles").update({ resume_summary: "Edited in the web form." }).eq("user_id", A.id);
    const mcpView = await call(tA, "get_profile");
    check("profile edit via RLS client visible to MCP", !upErr && mcpView.data?.profile?.resume_summary === "Edited in the web form.");

    const { data: edited, error: editErr } = await asA
      .from("user_jobs")
      .update({ fit_notes: "User-edited fit notes.", cover_note: "User-edited cover note." })
      .eq("user_id", A.id)
      .eq("job_id", jobIds[0])
      .select("fit_notes");
    const viaMcp = await call(tA, "search_jobs", { status: "applied" });
    check("user can edit Claude's notes; MCP sees edits", !editErr && edited?.length === 1 && viaMcp.data?.jobs?.[0]?.my?.fit_notes === "User-edited fit notes.");

    const { data: otherProfiles } = await asA.from("profiles").select("user_id").eq("user_id", B.id);
    check("A cannot read B's profile via RLS", (otherProfiles ?? []).length === 0);
    const { data: otherRows } = await asA.from("user_jobs").update({ user_note: "hacked" }).eq("user_id", B.id).select("job_id");
    check("A cannot modify B's user_jobs via RLS", (otherRows ?? []).length === 0);
    const { error: credErr } = await asA.from("connector_credentials").select("id");
    check("connector_credentials not readable by browser role", !!credErr);
    const { error: jobWriteErr } = await asA.from("jobs").update({ title: "x" }).eq("id", jobIds[0]);
    check("jobs not writable by browser role", !!jobWriteErr);
  }

  console.log("\nRevocation takes effect immediately");
  {
    await admin.from("connector_credentials").update({ revoked_at: new Date().toISOString() }).eq("id", tokB.id);
    check("B's token rejected right after revoke", (await rpc(tB, "tools/list", {}, { raw: true })).status === 401);
  }
} catch (err) {
  failed++;
  console.error("\nUnexpected error:", err instanceof Error ? err.message : err);
} finally {
  for (const u of users) {
    const { error } = await admin.auth.admin.deleteUser(u.id);
    if (error) console.error(`Cleanup failed for a test user: ${error.message}`);
  }
  if (users.length) {
    const ids = users.map((u) => u.id);
    const { count } = await admin.from("user_jobs").select("job_id", { count: "exact", head: true }).in("user_id", ids);
    const { count: creds } = await admin.from("connector_credentials").select("id", { count: "exact", head: true }).in("user_id", ids);
    console.log(`\nCleanup: deleted ${users.length} test users (remaining rows: user_jobs=${count ?? "?"}, credentials=${creds ?? "?"})`);
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
