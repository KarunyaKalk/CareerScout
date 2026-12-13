// Resume keyword extraction and job matching. Deterministic keyword rules only:
// the app never calls an AI model. Pure functions (no server-only) so they can
// be unit-tested with `node --test`.

export type Track = "software" | "data" | "product" | "design" | "marketing";
export const RESUME_TRACKS: readonly Track[] = ["software", "data", "product", "design", "marketing"];
export const MAX_RESUMES = 3;

type SkillDef = {
  name: string; // canonical display name
  track: Track;
  aliases?: string[]; // literal phrases, matched case-insensitively on word boundaries
  pattern?: RegExp; // custom rule for ambiguous names (e.g. "Go", "C", "Excel")
};

// Skills an early-career tech, product or marketing candidate is likely to list.
const SKILLS: SkillDef[] = [
  // Languages
  { name: "Python", track: "software" },
  { name: "Java", track: "software" },
  { name: "JavaScript", track: "software", aliases: ["javascript", "js", "es6"] },
  { name: "TypeScript", track: "software", aliases: ["typescript"] },
  { name: "C++", track: "software", aliases: ["c++", "cpp"] },
  { name: "C", track: "software", pattern: /(?<![a-z0-9+#.])c(?=\s*(?:\/\s*c\+\+|,\s*c\+\+|programming|language))/i },
  { name: "C#", track: "software", aliases: ["c#", "csharp"] },
  { name: "Go", track: "software", aliases: ["golang"], pattern: /(?<![a-z0-9])go(?=\s*\(golang\)|\s*lang\b)/i },
  { name: "Rust", track: "software" },
  { name: "Kotlin", track: "software" },
  { name: "Swift", track: "software" },
  { name: "PHP", track: "software" },
  { name: "Ruby", track: "software" },
  { name: "Scala", track: "software" },
  { name: "Dart", track: "software" },
  { name: "R", track: "data", pattern: /(?<![a-z0-9])(?:r programming|rstudio|r language|r\/python|python\/r)(?![a-z0-9])/i },
  { name: "SQL", track: "data", aliases: ["sql", "mysql", "postgresql", "postgres", "sqlite", "pl/sql", "t-sql"] },
  { name: "Bash", track: "software", aliases: ["bash", "shell scripting"] },
  // Web / frontend
  { name: "HTML", track: "software", aliases: ["html", "html5"] },
  { name: "CSS", track: "software", aliases: ["css", "css3", "sass", "scss"] },
  { name: "React", track: "software", aliases: ["react", "react.js", "reactjs"] },
  { name: "Next.js", track: "software", aliases: ["next.js", "nextjs"] },
  { name: "Angular", track: "software", aliases: ["angular", "angularjs"] },
  { name: "Vue", track: "software", aliases: ["vue", "vue.js", "vuejs"] },
  { name: "Redux", track: "software" },
  { name: "Tailwind CSS", track: "software", aliases: ["tailwind", "tailwindcss", "tailwind css"] },
  { name: "React Native", track: "software", aliases: ["react native"] },
  { name: "Flutter", track: "software" },
  { name: "Android", track: "software" },
  { name: "iOS", track: "software" },
  // Backend
  { name: "Node.js", track: "software", aliases: ["node.js", "nodejs", "node js"] },
  { name: "Express", track: "software", aliases: ["express.js", "expressjs"] },
  { name: "Django", track: "software" },
  { name: "Flask", track: "software" },
  { name: "FastAPI", track: "software", aliases: ["fastapi"] },
  { name: "Spring Boot", track: "software", aliases: ["spring boot", "springboot", "spring framework"] },
  { name: ".NET", track: "software", aliases: [".net", "asp.net", "dotnet"] },
  { name: "REST APIs", track: "software", aliases: ["rest api", "rest apis", "restful"] },
  { name: "GraphQL", track: "software" },
  { name: "Microservices", track: "software", aliases: ["microservices", "microservice"] },
  { name: "MongoDB", track: "software", aliases: ["mongodb", "mongo"] },
  { name: "Redis", track: "software" },
  { name: "Firebase", track: "software" },
  { name: "Supabase", track: "software" },
  // DevOps / cloud
  { name: "Git", track: "software", aliases: ["git", "github", "gitlab"] },
  { name: "Docker", track: "software" },
  { name: "Kubernetes", track: "software", aliases: ["kubernetes", "k8s"] },
  { name: "AWS", track: "software", aliases: ["aws", "amazon web services"] },
  { name: "GCP", track: "software", aliases: ["gcp", "google cloud"] },
  { name: "Azure", track: "software" },
  { name: "Linux", track: "software" },
  { name: "CI/CD", track: "software", aliases: ["ci/cd", "ci cd", "github actions", "jenkins"] },
  { name: "Data Structures & Algorithms", track: "software", aliases: ["data structures", "algorithms", "dsa"] },
  { name: "OOP", track: "software", aliases: ["oop", "oops", "object oriented", "object-oriented"] },
  { name: "System Design", track: "software", aliases: ["system design"] },
  { name: "Testing", track: "software", aliases: ["unit testing", "jest", "selenium", "pytest", "junit"] },
  // Data / ML
  { name: "Pandas", track: "data" },
  { name: "NumPy", track: "data", aliases: ["numpy"] },
  { name: "Scikit-learn", track: "data", aliases: ["scikit-learn", "sklearn", "scikit learn"] },
  { name: "TensorFlow", track: "data", aliases: ["tensorflow"] },
  { name: "PyTorch", track: "data", aliases: ["pytorch"] },
  { name: "Machine Learning", track: "data", aliases: ["machine learning", "ml"] },
  { name: "Deep Learning", track: "data", aliases: ["deep learning", "neural networks", "cnn", "rnn"] },
  { name: "NLP", track: "data", aliases: ["nlp", "natural language processing"] },
  { name: "Computer Vision", track: "data", aliases: ["computer vision", "opencv"] },
  { name: "LLMs", track: "data", aliases: ["llm", "llms", "generative ai", "genai", "langchain", "rag"] },
  { name: "Statistics", track: "data", aliases: ["statistics", "statistical analysis", "probability"] },
  { name: "Data Analysis", track: "data", aliases: ["data analysis", "data analytics", "exploratory data analysis", "eda"] },
  { name: "Data Visualization", track: "data", aliases: ["data visualization", "data visualisation", "matplotlib", "seaborn"] },
  { name: "Power BI", track: "data", aliases: ["power bi", "powerbi"] },
  { name: "Tableau", track: "data" },
  { name: "Excel", track: "data", pattern: /(?<![a-z0-9])(?:ms |microsoft |advanced )?excel(?!\s+(?:in|at)\b)(?![a-z0-9])/i },
  { name: "Spark", track: "data", aliases: ["spark", "pyspark", "apache spark"] },
  { name: "Hadoop", track: "data" },
  { name: "ETL", track: "data", aliases: ["etl", "data pipelines", "data pipeline", "airflow"] },
  { name: "Data Warehousing", track: "data", aliases: ["data warehouse", "data warehousing", "snowflake", "bigquery", "redshift", "dbt"] },
  // Product
  { name: "Product Management", track: "product", aliases: ["product management", "product manager", "product owner", "associate product manager"] },
  { name: "Product Roadmaps", track: "product", aliases: ["roadmap", "roadmaps", "roadmapping"] },
  { name: "PRDs", track: "product", aliases: ["prd", "prds", "product requirements"] },
  { name: "User Research", track: "product", aliases: ["user research", "user interviews", "customer interviews", "usability testing"] },
  { name: "A/B Testing", track: "product", aliases: ["a/b testing", "a/b tests", "ab testing", "experimentation"] },
  { name: "Product Analytics", track: "product", aliases: ["product analytics", "mixpanel", "amplitude", "google analytics", "funnel analysis"] },
  { name: "Agile", track: "product", aliases: ["agile", "scrum", "jira", "sprint planning"] },
  { name: "Go-to-Market", track: "product", aliases: ["go-to-market", "go to market", "gtm"] },
  { name: "Stakeholder Management", track: "product", aliases: ["stakeholder management", "stakeholders"] },
  // Design
  { name: "Figma", track: "design" },
  { name: "UI Design", track: "design", aliases: ["ui design", "ui/ux", "ui ux", "user interface design", "visual design"] },
  { name: "UX Design", track: "design", aliases: ["ux design", "user experience", "ux research", "interaction design"] },
  { name: "Wireframing", track: "design", aliases: ["wireframing", "wireframes", "prototyping", "prototype"] },
  { name: "Adobe XD", track: "design", aliases: ["adobe xd"] },
  { name: "Design Systems", track: "design", aliases: ["design system", "design systems"] },
  // Marketing
  { name: "Digital Marketing", track: "marketing", aliases: ["digital marketing"] },
  { name: "SEO", track: "marketing", aliases: ["seo", "search engine optimization", "search engine optimisation"] },
  { name: "SEM", track: "marketing", aliases: ["sem", "search engine marketing"] },
  { name: "Social Media Marketing", track: "marketing", aliases: ["social media marketing", "social media management", "smm"] },
  { name: "Content Writing", track: "marketing", aliases: ["content writing", "content creation", "content strategy"] },
  { name: "Copywriting", track: "marketing", aliases: ["copywriting", "copy writing"] },
  { name: "Google Ads", track: "marketing", aliases: ["google ads", "google adwords", "adwords"] },
  { name: "Meta Ads", track: "marketing", aliases: ["meta ads", "facebook ads", "instagram ads"] },
  { name: "Email Marketing", track: "marketing", aliases: ["email marketing", "mailchimp"] },
  { name: "Google Analytics", track: "marketing", aliases: ["google analytics", "ga4"] },
  { name: "HubSpot", track: "marketing", aliases: ["hubspot"] },
  { name: "Brand Strategy", track: "marketing", aliases: ["brand strategy", "branding", "brand management"] },
  { name: "Market Research", track: "marketing", aliases: ["market research"] },
];

// Role phrases count extra towards a track (e.g. "aspiring Product Manager").
const ROLE_HINTS: Array<{ track: Track; re: RegExp }> = [
  { track: "software", re: /\b(software (engineer|developer|development)|sde|full[\s-]?stack|front[\s-]?end|back[\s-]?end|web developer|mobile developer|devops)\b/gi },
  { track: "data", re: /\b(data (analyst|scientist|science|engineer|engineering)|business analyst|ml engineer|machine learning engineer|ai engineer)\b/gi },
  { track: "product", re: /\b(product (manager|management|analyst|owner)|associate product manager)\b/gi },
  { track: "design", re: /\b(ui\/?ux designer|product designer|ux designer|ui designer|interaction designer)\b/gi },
  { track: "marketing", re: /\b(marketing (intern|executive|associate|analyst|manager)|digital marketer|seo (analyst|executive|specialist)|social media (manager|executive|intern)|content (writer|strategist|marketer)|growth marketer)\b/gi },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// Word-ish boundaries that also work for names like "C++", "C#", ".NET", "Node.js".
function phraseRe(phrase: string, flags = "i"): RegExp {
  return new RegExp(`(?<![a-z0-9+#])${escapeRe(phrase.toLowerCase())}(?![a-z0-9+#])`, flags);
}

const COMPILED = SKILLS.map((s) => ({
  ...s,
  res: [
    ...(s.pattern ? [s.pattern] : []),
    ...(s.aliases ?? (s.pattern ? [] : [s.name])).map((a) => phraseRe(a)),
  ],
}));
const BY_NAME = new Map(COMPILED.map((s) => [s.name.toLowerCase(), s]));

/** Canonical skill names found in the text, in dictionary order. */
export function extractSkills(text: string): string[] {
  return COMPILED.filter((s) => s.res.some((re) => re.test(text))).map((s) => s.name);
}

/** Tracks the resume points to: any track with ≥2 signals (skills + role phrases). */
export function inferTracks(text: string, skills: string[]): Track[] {
  const points: Record<Track, number> = { software: 0, data: 0, product: 0, design: 0, marketing: 0 };
  for (const name of skills) {
    const def = BY_NAME.get(name.toLowerCase());
    if (def) points[def.track]++;
  }
  for (const { track, re } of ROLE_HINTS) points[track] += 2 * Math.min(2, text.match(re)?.length ?? 0);
  return RESUME_TRACKS.filter((t) => points[t] >= 2);
}

export function analyzeResume(text: string): { skills: string[]; tracks: Track[] } {
  const skills = extractSkills(text);
  return { skills, tracks: inferTracks(text, skills) };
}

/** Rules for a skill name: dictionary rules for known skills, a literal phrase otherwise. */
function rulesFor(skill: string): RegExp[] {
  const def = BY_NAME.get(skill.toLowerCase());
  return def ? def.res : [phraseRe(skill)];
}

/** The given skills that a job's title + description mention. */
export function matchSkills(jobText: string, skills: string[]): string[] {
  return skills.filter((s) => rulesFor(s).some((re) => re.test(jobText)));
}

export type ResumeMatcher = { skills: string[]; tracks: string[] };

/**
 * A job fits a resume when it is in one of the resume's tracks or mentions at
 * least 2 of its skills. Returns the matched skills, or null when it doesn't fit.
 */
export function matchJob(
  job: { title: string; description: string | null; track: string | null },
  resume: ResumeMatcher,
): string[] | null {
  const matched = matchSkills(`${job.title}\n${job.description ?? ""}`, resume.skills);
  const inTrack = job.track != null && resume.tracks.includes(job.track);
  return inTrack || matched.length >= 2 ? matched : null;
}

/** Collapses whitespace from PDF/text extraction and caps the length. */
export function cleanResumeText(raw: string, max = 60000): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}
