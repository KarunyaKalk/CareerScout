// Unit tests for the job-collection rules (pure functions, no network, no DB).
// Run: npm test   (Node >= 23 runs the imported .ts file directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyTrack,
  cleanTitle,
  dedupeKey,
  fingerprints,
  htmlToText,
  isFresherRole,
  minYearsRequired,
  normalizeUrl,
  titleCouldBeFresherTech,
  geoIncludesIndia,
  mapJobicy,
  mapJSearch,
  publisherSlug,
  trustIssue,
  jsearchDue,
  jsearchRunIndex,
} from "../src/lib/collect/normalize.ts";
import { sourceLabel } from "../src/lib/format.ts";

test("classifyTrack: tech/product tracks", () => {
  assert.equal(classifyTrack("Software Engineer, New Grad"), "software");
  assert.equal(classifyTrack("Software Engineer - UI Test"), "software");
  assert.equal(classifyTrack("Frontend Developer Intern"), "software");
  assert.equal(classifyTrack("Data Science Intern"), "data");
  assert.equal(classifyTrack("Junior Machine Learning Engineer"), "data");
  assert.equal(classifyTrack("Product Management Intern"), "product");
  assert.equal(classifyTrack("Associate Product Manager"), "product");
  assert.equal(classifyTrack("UX/UI Designer (Fresher)"), "design");
});

test("classifyTrack: marketing roles, but not sales jobs dressed up as marketing", () => {
  for (const t of ["Marketing Intern", "Digital Marketing Executive (Fresher)", "SEO Analyst Intern", "Social Media Intern",
    "Content Writer Intern", "Product Marketing Associate", "Brand Marketing Intern", "Growth Marketing Intern"]) {
    assert.equal(classifyTrack(t), "marketing", t);
  }
  for (const t of ["Sales & Marketing Intern", "Business Development and Marketing Executive", "Telecalling Marketing Executive"]) {
    assert.notEqual(classifyTrack(t), "marketing", t);
  }
  // tech titles are unchanged
  assert.equal(classifyTrack("Backend Developer Intern"), "software");
  assert.ok(isFresherRole("Digital Marketing Intern", null));
  assert.ok(!isFresherRole("Marketing Manager", "5+ years of experience"));
});

test("trustIssue: commission-only / MLM marketing postings are rejected", () => {
  assert.ok(trustIssue("Marketing Intern", "This is a commission-based role with unlimited earning potential."));
  assert.ok(trustIssue("Marketing Executive", "Join our network marketing team."));
  assert.equal(trustIssue("Digital Marketing Intern", "Run SEO and social campaigns. Stipend: Rs 15,000/month."), null);
});

test("classifyTrack: out-of-scope roles are not tech", () => {
  for (const t of [
    "Sales Engineer",
    "Talent Acquisition Partner",
    "Data Annotator",
    "Polish AI Data Rater",
    "Data Entry Intern",
    "Graphic Design Intern",
    "CAD Design Intern",
    "Engineer / Executive Project Planning",
    "Hindi - AI Voice Data Collection Project",
  ]) {
    assert.ok(!["software", "data", "product", "design"].includes(classifyTrack(t)), `${t} -> ${classifyTrack(t)}`);
  }
});

test("minYearsRequired reads experience, ignores unrelated years", () => {
  assert.equal(minYearsRequired("We need 3+ years of experience in Java."), 3);
  assert.equal(minYearsRequired("Founded 10 years ago. Experience: 1-2 yrs in React."), 1);
  assert.equal(minYearsRequired("0 to 1 years of experience preferred"), 0);
  assert.equal(minYearsRequired("Great team, free lunch."), null);
  assert.equal(minYearsRequired(null), null);
});

test("isFresherRole: internships and graduate titles always qualify", () => {
  assert.ok(isFresherRole("Software Engineer Intern", "3+ years of experience"));
  assert.ok(isFresherRole("Graduate Engineer Trainee", null));
  assert.ok(isFresherRole("Software Engineer, New Grad", null));
});

test("isFresherRole: 0-1 yrs qualifies, 2+ yrs and senior titles do not", () => {
  assert.ok(isFresherRole("Software Engineer", "0-1 years of experience"));
  assert.ok(isFresherRole("Associate Product Manager", "1-3 years of experience"));
  assert.ok(isFresherRole("Data Analyst", "Freshers are welcome to apply"));
  assert.ok(!isFresherRole("Software Engineer", "2+ years of experience required"));
  assert.ok(!isFresherRole("Senior Software Engineer", "0-1 years of experience"));
  assert.ok(!isFresherRole("SDE 2 Infra", null));
  assert.ok(!isFresherRole("Software Development Engineer II", null));
  assert.ok(!isFresherRole("Product Manager", "1 year of experience"));
});

test("isFresherRole: unknown experience needs an entry-level hint", () => {
  assert.ok(!isFresherRole("Software Engineer", "Build APIs."));
  assert.ok(isFresherRole("Software Engineer", "Build APIs.", "entry_level"));
  assert.ok(isFresherRole("Software Engineer", null, "internship"));
});

test("titleCouldBeFresherTech pre-filter", () => {
  assert.ok(titleCouldBeFresherTech("Developer : C++/ADAS"));
  assert.ok(!titleCouldBeFresherTech("Senior Data Engineer"));
  assert.ok(!titleCouldBeFresherTech("Account Manager"));
});

test("cleanTitle removes Bosch region prefixes and underscores", () => {
  assert.equal(cleanTitle("IN_RBIN_Sr Engineer_Front Line"), "Sr Engineer Front Line");
  assert.equal(cleanTitle("IN_Bosch Rexroth India_Engineer - Testing"), "Engineer - Testing");
  assert.equal(cleanTitle("  Software   Engineer "), "Software Engineer");
});

test("normalizeUrl strips tracking but keeps job-identifying params", () => {
  assert.equal(normalizeUrl("https://Himalayas.app/companies/x/jobs/y/?utm_source=api#top"), "https://himalayas.app/companies/x/jobs/y");
  // Stripe: different jobs differ only by gh_jid, so it must be kept.
  assert.notEqual(
    normalizeUrl("https://stripe.com/jobs/search?gh_jid=1"),
    normalizeUrl("https://stripe.com/jobs/search?gh_jid=2"),
  );
  assert.equal(
    normalizeUrl("https://stripe.com/jobs/search?gh_src=abc&gh_jid=1"),
    normalizeUrl("https://stripe.com/jobs/search?gh_jid=1"),
  );
});

test("dedupeKey: same role across sources/cities matches, different roles do not", () => {
  assert.equal(dedupeKey("Stripe", "Software Engineer, New Grad"), dedupeKey("Stripe Inc.", "Software Engineer, New Grad (Remote)"));
  assert.equal(dedupeKey("Cloud Counselage Pvt Ltd", "Android Intern"), dedupeKey("Cloud Counselage", "Android Intern - India"));
  assert.notEqual(dedupeKey("Stripe", "Software Engineer, New Grad"), dedupeKey("Stripe", "Data Scientist, New Grad"));
  assert.notEqual(dedupeKey("Stripe", "Software Engineer"), dedupeKey("Rubrik", "Software Engineer"));
});

test("fingerprints: url_fp ignores tracking, ct_fp ignores location", () => {
  const a = fingerprints("Rubrik", "Software Engineer Intern", "Bangalore", "https://x.com/j/1?utm_source=a");
  const b = fingerprints("Rubrik", "Software Engineer Intern", "Pune", "https://x.com/j/1");
  assert.equal(a.url_fp, b.url_fp);
  assert.equal(a.ct_fp, b.ct_fp);
  assert.match(a.url_fp, /^[0-9a-f]{64}$/);
});

test("htmlToText decodes Greenhouse double-encoded HTML", () => {
  assert.equal(htmlToText("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Java&lt;/li&gt;&lt;/ul&gt;"), "Hello & welcome\n- Java");
  assert.equal(htmlToText(""), null);
});

// ---------------------------------------------------------------- resumes
import { analyzeResume, cleanResumeText, extractSkills, matchJob, matchSkills } from "../src/lib/resume/extract.ts";

const CSE_RESUME = `Karan Sharma — B.Tech Computer Science (2026)
Aspiring Software Engineer. Skills: C/C++, Java, Python, JavaScript, React.js, Node.js, Express.js,
MongoDB, MySQL, Git, Docker, REST APIs, Data Structures and Algorithms, OOPs.
Projects: built a MERN e-commerce app; Pandas + Matplotlib analysis of IPL data.`;

test("extractSkills finds CSE resume skills with aliases", () => {
  const skills = extractSkills(CSE_RESUME);
  for (const s of ["C", "C++", "Java", "Python", "JavaScript", "React", "Node.js", "Express", "MongoDB", "SQL", "Git", "Docker", "REST APIs", "Data Structures & Algorithms", "OOP", "Pandas", "Data Visualization"]) {
    assert.ok(skills.includes(s), `missing ${s}`);
  }
});

test("extractSkills avoids ambiguous false positives", () => {
  const skills = extractSkills("I excel in teamwork. Let's go to market. The rest is history. Ready to go. HTML pages.");
  for (const s of ["Excel", "Go", "REST APIs", "R", "C", "Machine Learning"]) assert.ok(!skills.includes(s), `false positive ${s}`);
  assert.ok(skills.includes("HTML"));
  assert.ok(!extractSkills("JavaScript developer").includes("Java"));
  assert.ok(extractSkills("Advanced Excel, Power BI").includes("Excel"));
  assert.ok(extractSkills("Golang, gRPC").includes("Go"));
});

test("analyzeResume infers job areas", () => {
  assert.deepEqual(analyzeResume(CSE_RESUME).tracks, ["software", "data"]);
  const pm = analyzeResume("Aspiring Associate Product Manager. Wrote PRDs, ran user interviews, A/B testing with Mixpanel, Jira.");
  assert.ok(pm.tracks.includes("product"));
  assert.ok(!pm.tracks.includes("design"));
  assert.deepEqual(analyzeResume("Figma, wireframes and UI/UX case studies").tracks, ["design"]);
  const mkt = analyzeResume("Digital Marketing Intern at a D2C brand: ran Google Ads and Meta Ads, SEO for the blog, social media marketing, Canva.");
  assert.deepEqual(mkt.tracks, ["marketing"]);
  assert.ok(["Digital Marketing", "SEO", "Google Ads", "Meta Ads", "Social Media Marketing"].every((k) => mkt.skills.includes(k)), mkt.skills.join());
  assert.ok(matchJob({ title: "Marketing Intern", description: null, track: "marketing" }, mkt));
  assert.equal(matchJob({ title: "Backend Developer Intern", description: "Node.js, PostgreSQL", track: "software" }, mkt), null);
});

test("matchJob filters by job area or 2+ skills", () => {
  const resume = { skills: ["React", "Node.js", "SQL"], tracks: ["software"] };
  assert.deepEqual(matchJob({ title: "Frontend Intern", description: "Work with React and Next.js", track: "software" }, resume), ["React"]);
  assert.deepEqual(matchJob({ title: "Data Analyst Intern", description: "SQL, Node.js scripts", track: "data" }, resume), ["Node.js", "SQL"]);
  assert.equal(matchJob({ title: "Data Analyst Intern", description: "SQL and Tableau", track: "data" }, resume), null);
  // User-added skills that aren't in the dictionary match as phrases.
  assert.deepEqual(matchSkills("Experience with Solidity smart contracts", ["Solidity"]), ["Solidity"]);
});

test("cleanResumeText normalizes whitespace and caps length", () => {
  assert.equal(cleanResumeText("  a \t b\u0000\n\n\n\n c  "), "a b\n\nc");
  assert.equal(cleanResumeText("x".repeat(10), 5), "xxxxx");
});

test("classifyTrack excludes data-training gigs and inspection/review roles", () => {
  for (const t of ["Ubuntu/Linux User for AI Data Training", "AI Data Quality Analyst", "Document Review Analyst (US Healthcare)", "Inspection QC Analyst, Granite"]) {
    assert.equal(classifyTrack(t), "other", t);
  }
  assert.equal(classifyTrack("Junior Machine Learning Engineer"), "data");
});

test("geoIncludesIndia: Jobicy regions", () => {
  assert.equal(geoIncludesIndia("India"), true);
  assert.equal(geoIncludesIndia("APAC"), true);
  assert.equal(geoIncludesIndia("APAC,  EMEA,  LATAM,  Canada,  USA"), true);
  assert.equal(geoIncludesIndia("APAC,  Singapore"), false);
  assert.equal(geoIncludesIndia("APAC,  Hong Kong"), false);
  assert.equal(geoIncludesIndia("USA"), false);
  assert.equal(geoIncludesIndia(""), false);
  assert.equal(geoIncludesIndia(undefined), false);
});

test("mapJobicy: maps a posting and its level", () => {
  const job = mapJobicy({
    url: "https://jobicy.com/jobs/1-junior-dev",
    jobTitle: " Junior Developer ",
    companyName: "Acme",
    jobGeo: "APAC,  EMEA",
    jobLevel: "Entry-Level, Junior",
    jobType: ["Full-Time"],
    jobDescription: "<p>Build &amp; ship</p>",
    pubDate: "2026-12-13T03:29:01+00:00",
  });
  assert.deepEqual(job, {
    company: "Acme",
    title: "Junior Developer",
    location: "Remote (APAC, EMEA)",
    posted_date: "2026-12-13",
    apply_link: "https://jobicy.com/jobs/1-junior-dev",
    description: "Build & ship",
    india: true,
    level_hint: "entry_level",
    aggregator: true,
  });
  assert.equal(mapJobicy({ jobTitle: "No link" }), null);
  assert.equal(mapJobicy({ url: "https://x", jobTitle: "Intern", companyName: "A", jobType: "Internship", jobLevel: "Any" }).level_hint, "internship");
  assert.equal(mapJobicy({ url: "https://x", jobTitle: "Intern" }), null, "no company -> skipped");
  const decoded = mapJobicy({ url: "https://x", jobTitle: "QA &amp; Test Intern &#8211; Remote", companyName: "Smith &#x26; Co" });
  assert.equal(decoded.title, "QA & Test Intern – Remote");
  assert.equal(decoded.company, "Smith & Co");
});

test("mapJSearch: prefers direct apply link, tags publisher, reads experience", () => {
  const job = mapJSearch({
    employer_name: "Zeta",
    job_title: "Software Engineer",
    job_publisher: "LinkedIn",
    job_apply_link: "https://www.linkedin.com/jobs/view/123",
    apply_options: [
      { publisher: "LinkedIn", apply_link: "https://www.linkedin.com/jobs/view/123", is_direct: false },
      { publisher: "Zeta", apply_link: "https://jobs.lever.co/zeta/abc", is_direct: true },
    ],
    job_city: "Bengaluru",
    job_state: "Karnataka",
    job_country: "IN",
    job_is_remote: false,
    job_posted_at_datetime_utc: "2026-12-10T08:00:00.000Z",
    job_employment_type: "FULLTIME",
    job_required_experience: { no_experience_required: false, required_experience_in_months: 12 },
    job_description: "Freshers welcome.",
  });
  assert.equal(job.apply_link, "https://jobs.lever.co/zeta/abc");
  assert.equal(job.location, "Bengaluru, Karnataka");
  assert.equal(job.posted_date, "2026-12-10");
  assert.equal(job.india, true);
  assert.equal(job.level_hint, "entry_level");
  assert.equal(job.source, "jsearch:LinkedIn");
  assert.equal(job.aggregator, true);

  const sparse = mapJSearch({ employer_name: "Acme", job_title: "Data Analyst Intern", job_apply_link: "https://in.indeed.com/viewjob?jk=1", job_employment_type: "INTERN", job_is_remote: true, job_posted_at_timestamp: 1765584000 });
  assert.equal(sparse.company, "Acme");
  assert.equal(mapJSearch({ job_title: "SDE", job_apply_link: "https://x" }), null, "no company -> skipped");
  assert.equal(sparse.location, "India (Remote)");
  assert.equal(sparse.india, true);
  assert.equal(sparse.level_hint, "internship");
  assert.equal(sparse.source, "jsearch:Web");
  assert.equal(sparse.posted_date, "2025-12-13");
  assert.equal(mapJSearch({ job_title: "x" }), null);
  assert.equal(mapJSearch({ job_apply_link: "https://x" }), null);
  assert.equal(mapJSearch({ employer_name: "A", job_title: "SDE", job_apply_link: "https://x", job_country: "US", job_city: "Austin" }).india, false);
});

test("publisherSlug + sourceLabel", () => {
  assert.equal(publisherSlug("Naukri.com"), "Naukri.com");
  assert.equal(publisherSlug("<script>LinkedIn</script>"), "scriptLinkedInscript");
  assert.equal(publisherSlug(null), "Web");
  assert.equal(sourceLabel("jsearch:LinkedIn"), "LinkedIn (via JSearch)");
  assert.equal(sourceLabel("jsearch:india"), "JSearch");
  assert.equal(sourceLabel("jobicy:india"), "Jobicy");
  assert.equal(sourceLabel("himalayas:india"), "Himalayas");
  assert.equal(sourceLabel("greenhouse:okta"), "Company careers (Greenhouse)");
  assert.equal(sourceLabel("demo_seed"), "Demo data");
});

test("trustIssue: rejects pay-to-join and clerical roles, keeps real tech roles", () => {
  assert.equal(trustIssue("Full Stack Intern", "Selected candidates must pay a registration fee of Rs. 2000."), "asks candidates to pay");
  assert.equal(trustIssue("Python Intern", "Training fees: INR 5000, certificate provided."), "asks candidates to pay");
  assert.equal(trustIssue("Intern - Backend ops", "Handle backend banking operations. Data entry and record management."), "clerical role, not tech");
  assert.equal(trustIssue("Sales Operations Intern", "Support the sales team."), "operations role, not tech");
  assert.equal(trustIssue("Software Engineer Intern", "Build APIs. There is no registration fee and we never ask for any fees."), null);
  assert.equal(trustIssue("DevOps Engineer Intern", "CI/CD pipelines."), null);
  assert.equal(trustIssue("Product Operations Associate", "Work with PMs."), null);
  assert.equal(trustIssue("Software Developer Intern", "Includes some data entry for test fixtures."), null);
  assert.equal(trustIssue("Backend Engineer (Fresher)", null), null);
});

test("jsearchDue: only 3 of the 12 two-hourly runs call JSearch (free-plan quota)", () => {
  const runs = Array.from({ length: 12 }, (_, i) => Date.UTC(2026, 11, 13, i * 2, 3));
  assert.deepEqual(runs.filter(jsearchDue).map((t) => new Date(t).getUTCHours()), [2, 8, 14]);
  assert.equal(jsearchDue(Date.UTC(2026, 11, 13, 14, 59)), true); // a delayed cron run still counts
  assert.equal(jsearchDue(Date.UTC(2026, 11, 13, 15, 0)), false);
  assert.equal(jsearchDue(Date.UTC(2026, 11, 13, 0, 0)), false);
  // 3 runs/day for 31 days = 93, well under the 200/month plan
  assert.ok(3 * 31 < 200);
});

test("jsearchRunIndex: the 3 daily runs step through every query in turn", () => {
  const idx = [];
  for (let d = 0; d < 4; d++) for (const h of [2, 8, 14]) idx.push(jsearchRunIndex(Date.UTC(2026, 11, 13 + d, h, 40)) % 12);
  assert.equal(new Set(idx).size, 12);
  for (let i = 1; i < idx.length; i++) assert.equal(idx[i], (idx[i - 1] + 1) % 12);
});
