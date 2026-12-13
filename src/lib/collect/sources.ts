// Public, key-less company job boards (direct ATS feeds), all verified to return
// India-based openings. The collector keeps only fresher (0-1 yrs) / internship
// tech and product roles, so most postings on each board are filtered out.
// Add or remove boards here; nothing else changes.

export type AtsKind = "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "himalayas" | "adzuna";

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
  // Free aggregators (many companies). Adzuna runs only when ADZUNA_APP_ID/KEY are set.
  { ats: "himalayas", board: "india", company: "" },
  { ats: "adzuna", board: "india", company: "" },
];
