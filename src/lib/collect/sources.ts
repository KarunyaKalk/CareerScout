// Public, key-less company job boards (direct ATS feeds), all verified to return
// India-based openings. The collector keeps only fresher (0-1 yrs) / internship
// tech and product roles, so most postings on each board are filtered out.
// Add or remove boards here; nothing else changes.

export type AtsKind = "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "himalayas" | "adzuna" | "jobicy" | "jsearch";

export type BoardSource = {
  ats: AtsKind;
  board: string; // board token / company slug used in the ATS API URL ("india" for aggregators)
  company: string; // display name stored on the job (aggregators use each posting's company)
};

export const SOURCES: BoardSource[] = [
  { ats: "greenhouse", board: "razorpaysoftwareprivatelimited", company: "Razorpay" },
  { ats: "greenhouse", board: "groww", company: "Groww" },
  { ats: "greenhouse", board: "inmobi", company: "InMobi" },
  { ats: "greenhouse", board: "hackerrank", company: "HackerRank" },
  { ats: "greenhouse", board: "druva", company: "Druva" },
  { ats: "greenhouse", board: "rubrik", company: "Rubrik" },
  { ats: "greenhouse", board: "stripe", company: "Stripe" },
  { ats: "greenhouse", board: "sigmoid", company: "Sigmoid" },
  { ats: "lever", board: "meesho", company: "Meesho" },
  { ats: "lever", board: "cred", company: "CRED" },
  { ats: "lever", board: "mindtickle", company: "Mindtickle" },
  { ats: "lever", board: "fampay", company: "FamPay" },
  { ats: "lever", board: "paytm", company: "Paytm" },
  { ats: "lever", board: "zeta", company: "Zeta" },
  { ats: "ashby", board: "sarvam", company: "Sarvam AI" },
  { ats: "ashby", board: "plane", company: "Plane" },
  { ats: "ashby", board: "atlan", company: "Atlan" },
  { ats: "ashby", board: "composio", company: "Composio" },
  { ats: "smartrecruiters", board: "BoschGroup", company: "Bosch" },
  { ats: "smartrecruiters", board: "NielsenIQ", company: "NielsenIQ" },
  { ats: "smartrecruiters", board: "Swiggy", company: "Swiggy" },
  { ats: "smartrecruiters", board: "Experian", company: "Experian" },
  { ats: "smartrecruiters", board: "Freshworks", company: "Freshworks" },
  // Added 2026-12-13: large India hiring boards (verified to list India openings).
  { ats: "greenhouse", board: "highradius", company: "HighRadius" },
  { ats: "greenhouse", board: "observeai", company: "Observe.AI" },
  { ats: "greenhouse", board: "databricks", company: "Databricks" },
  { ats: "greenhouse", board: "mongodb", company: "MongoDB" },
  { ats: "greenhouse", board: "okta", company: "Okta" },
  { ats: "greenhouse", board: "zscaler", company: "Zscaler" },
  { ats: "greenhouse", board: "elastic", company: "Elastic" },
  { ats: "greenhouse", board: "twilio", company: "Twilio" },
  { ats: "greenhouse", board: "gitlab", company: "GitLab" },
  { ats: "greenhouse", board: "toast", company: "Toast" },
  { ats: "greenhouse", board: "coinbase", company: "Coinbase" },
  { ats: "lever", board: "nium", company: "Nium" },
  { ats: "ashby", board: "spotdraft", company: "SpotDraft" },
  { ats: "smartrecruiters", board: "WesternDigital", company: "Western Digital" },
  { ats: "smartrecruiters", board: "Continental", company: "Continental" },
  { ats: "smartrecruiters", board: "AveryDennison", company: "Avery Dennison" },
  // Aggregators (many companies). Adzuna runs only when ADZUNA_APP_ID/KEY are set;
  // JSearch (LinkedIn, Indeed, Naukri, Glassdoor via Google for Jobs) only when JSEARCH_API_KEY is set.
  { ats: "himalayas", board: "india", company: "" },
  { ats: "jobicy", board: "india", company: "" },
  { ats: "adzuna", board: "india", company: "" },
  { ats: "jsearch", board: "india", company: "" },
];
