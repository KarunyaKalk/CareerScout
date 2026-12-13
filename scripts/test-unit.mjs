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
} from "../src/lib/collect/normalize.ts";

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
