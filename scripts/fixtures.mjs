// Temporary job rows for the live test suites, so tests never depend on
// collected (changing) jobs. Every row uses source = 'test_fixture' and is
// deleted again in the suite's cleanup (deleteFixtureJobs also removes rows
// left behind by an interrupted earlier run).
import { createHash, randomUUID } from "node:crypto";

export const FIXTURE_SOURCE = "test_fixture";
export const FIXTURE_COMPANY = "Paytrail Test Co";

const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

/** Inserts `count` fixture jobs (titles "[TEST] Fixture Job 01"…) and returns them sorted by title. */
export async function createFixtureJobs(admin, count) {
  const run = randomUUID().slice(0, 8);
  const today = new Date().toISOString().slice(0, 10);
  const rows = Array.from({ length: count }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return {
      url_fp: sha256(`fixture-url-${run}-${n}`),
      ct_fp: sha256(`fixture-ct-${run}-${n}`),
      company: FIXTURE_COMPANY,
      title: `[TEST] Fixture Job ${n}`,
      location: "Bengaluru, India",
      posted_date: today,
      source: FIXTURE_SOURCE,
      apply_link: `https://example.com/careerscout-test/${run}/${n}`,
      description: "Temporary job created by the CareerScout test suite. Skills: React, Node.js, SQL.",
      track: "software",
      is_direct_ats: false,
    };
  });
  const { data, error } = await admin.from("jobs").insert(rows).select("id, title, apply_link, source");
  if (error) throw new Error(`insert fixture jobs failed: ${error.message}`);
  return data.sort((a, b) => a.title.localeCompare(b.title));
}

export async function deleteFixtureJobs(admin) {
  const { error, count } = await admin.from("jobs").delete({ count: "exact" }).eq("source", FIXTURE_SOURCE);
  if (error) console.error(`Cleanup of fixture jobs failed: ${error.message}`);
  return count ?? 0;
}
