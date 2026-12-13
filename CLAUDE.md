@AGENTS.md

# CareerScout Cloud

Job discovery, personalized job ranking and application tracking for early-career job seekers in India.
Built for the Volopay Product & Tech assignment under a <24h deadline: favour speed, reliability and a working demo over completeness.

## Core idea

- **Our app** collects, deduplicates, stores and displays jobs, and tracks applications.
- **The customer's own Claude** connects to our remote MCP server, reads their profile/resume and new jobs, scores each job, writes fit notes and cover notes, and saves results back through MCP tools.
- The app never "thinks". It is a data layer + UI + MCP server.

## Hard constraints

- **No AI inside the app.** No AI API keys, no AI SDKs (Anthropic, OpenAI, etc.), no model calls. All reasoning happens in the customer's external Claude.
- **All Claude-generated content is editable** in the UI (scores, fit notes, cover notes).
- Web app and MCP server must be publicly reachable (Vercel).
- Never commit secrets. Never invent credentials — use `.env.example` placeholders and ask the user for real values.
- Avoid overengineering. Prefer the simplest thing that demos reliably.

## Stack

- Next.js (App Router, `src/` dir) + TypeScript + Tailwind CSS v4
- Supabase: PostgreSQL + Auth (`@supabase/supabase-js`, `@supabase/ssr`)
- MCP: official `@modelcontextprotocol/sdk`, **Streamable HTTP** transport, served from a Next.js route handler
- Zod for input validation (MCP tool schemas, forms)
- Lucide React for icons
- Vercel for hosting; GitHub Actions cron for scheduled job collection

Note: this is a recent Next.js version with breaking changes — check `node_modules/next/dist/docs/` before using unfamiliar APIs.

## Planned architecture

```
GitHub Actions (cron) ──> POST /api/refresh (secret) ──> collectors ──> dedupe ──> Supabase `jobs`
Customer's Claude ──MCP (Streamable HTTP)──> /api/mcp ──> Supabase (profile, jobs, scores, applications)
Browser ──> Next.js pages (Supabase Auth) ──> view/edit jobs, scores, notes, application status
```

### Planned MCP tools

| Tool | Purpose |
| --- | --- |
| `get_profile` | Return the user's profile/resume and preferences |
| `save_profile` | Create/update profile/resume and preferences |
| `list_new_jobs` | Jobs not yet scored for this user |
| `submit_scores` | Save Claude's score, fit note, cover note per job |
| `search_jobs` | Filter/search stored jobs |
| `update_application` | Set application status / notes for a job |
| `refresh_jobs` | Trigger job collection |

## Code map

- `supabase/migrations/001_initial_schema.sql` — tables, constraints, indexes, RLS, grants, signup trigger
- `supabase/migrations/002_resumes.sql` — `resumes` (≤3 per user via trigger, owner-only RLS): extracted text + detected skills/tracks
- `supabase/migrations/003_closed_jobs_history.sql` — `jobs.closed_at/closed_reason` ('delisted'|'expired'), `user_jobs.closed_answer` ('applied'|'not_applied')
- `supabase/migrations/004_marketing_track.sql` — allows 'marketing' in `resumes.tracks` (jobs.track is free text)
- `src/lib/supabase/client.ts` — browser client (anon key, RLS)
- `src/lib/supabase/server.ts` — server client acting as the signed-in user (RLS applies)
- `src/lib/supabase/admin.ts` — service-role client, `server-only`, bypasses RLS; trusted server code only
- `src/lib/supabase/proxy.ts` + `src/proxy.ts` — session refresh + optimistic redirects (Next 16 `proxy`, not middleware)
- `src/lib/auth.ts` — `requireUser()` DAL (`getClaims()`: local ES256 JWT check, no Auth round trip); call in every protected page/action/route handler
- `src/app/(auth)/` — login, signup, Server Actions (`login`, `signup`, `logout`)
- `src/app/auth/callback/route.ts` — email confirmation handler
- `src/app/dashboard/` — protected dashboard: layout + nav, overview, `profile/` (form + Server Action, RLS), `connect/` (non-technical 6-step setup guide with live progress, connection keys, copyable scoring prompt `SCORING_PROMPT` in `lib/mcp/connect-instructions.ts`, FAQ)
- `src/lib/connectors.ts` — connector tokens: `csk_` + 32 random bytes, SHA-256 hash stored, create/list/revoke/resolve (service role, always user-scoped)
- `src/lib/mcp/server.ts` — McpServer with the 7 tools, built per request and bound to the token's user id
- `src/app/api/mcp/route.ts` — Streamable HTTP endpoint (stateless, JSON responses, POST only; Bearer auth; 401 + WWW-Authenticate)
- `src/lib/jobs.ts` — web data layer (RLS client): `getJobsForUser` (3 parallel queries: all of the user's own jobs + newest 300 open + 100 latest closed, so a user's older jobs never drop off; filters + relevance/recency sort), `getTrackedJobs`, `getDashboardStats`
- `src/lib/statuses.ts` — status list/labels/styles shared by UI, actions and MCP
- `src/lib/format.ts` — `sourceLabel`, `linkHost` (Apply button shows the destination host)
- `src/app/dashboard/jobs/` — jobs list (title + "Apply now" open the job's apply_link in a new tab), tabs `view=jobs|closed|history`, URL-based filters (`role, location, track (job area: software/data/product/design/marketing), min_score, status, sort`), job card (description lazy-loaded via `loadJobDescription`; lists never carry descriptions), notes editor, status select, Server Actions `saveJobNotes` / `updateApplicationStatus` / `answerClosedJob` / `loadJobDescription`
- `src/app/dashboard/tracker/` — Kanban board (drag-and-drop + per-card status menu, optimistic with rollback)
- `src/app/dashboard/error.tsx` — error boundary for dashboard pages (`retry` prop)
- `src/lib/collect/` — job collection: `sources.ts` (Greenhouse/Lever/Ashby/SmartRecruiters company boards + aggregators Himalayas + Jobicy (no key), Adzuna (only if `ADZUNA_APP_ID/KEY` set) and JSearch = LinkedIn/Indeed/Naukri/Glassdoor via Google for Jobs (only if `JSEARCH_API_KEY` set; 1 request per run to fit the free plan; source stored as `jsearch:<publisher>`); edit to add companies. Pure response mappers `mapJobicy`/`mapJSearch` live in `normalize.ts` and are unit-tested. LinkedIn is never scraped directly: its public pages return 429 + a bot challenge to automated requests, and we don't evade that), `index.ts` (fetch → India + tech/product/marketing tracks only (marketing excludes sales/BD/telecalling titles; commission-only/MLM postings rejected by `trustIssue`) + fresher filter: intern/graduate titles, or non-senior title with ≤1 yr experience in description / ATS entry level; 180-day max age → url_fp/ct_fp dedupe → insert → `scrape_runs` log)
- `src/lib/resume/` — `extract.ts` (pure keyword skill dictionary → skills + tracks, `matchJob`: job fits if its track is a resume track or it mentions ≥2 resume skills), `read-file.ts` (PDF via `unpdf` / .txt, 4 MB max; file itself not stored)
- `src/app/dashboard/profile/resumes.tsx` + `resume-actions.ts` — upload (max 3), edit detected skills/job areas, delete; jobs page `?resume=<id>|all` filter shows "Resume match" chips; MCP `get_profile` returns resumes
- `src/app/api/refresh/route.ts` — `POST` with `Authorization: Bearer $CRON_SECRET` runs a collection
- `.github/workflows/collect-jobs.yml` — cron every 2h (+ manual run); JSearch only runs at 02/08/14 UTC = 7:30 AM / 1:30 PM / 7:30 PM IST (`jsearchDue`; half its searches end in "via LinkedIn", 200 req/month free plan); needs repo secrets `APP_URL`, `CRON_SECRET`
- `vercel.json` — functions pinned to `bom1` (Mumbai), same region as the Supabase project (ap-south-1)
- `scripts/test-dashboard.mjs` — functional test calling real Server Actions over HTTP (run against `next start` of the current build; action ids differ in dev)
- `scripts/fixtures.mjs` — temporary `source = 'test_fixture'` jobs created/deleted by both live suites (tests never depend on collected jobs)
- `scripts/test-mcp.mjs` — live end-to-end test (`npm run test:mcp -- <baseUrl>`); creates & deletes 2 temp users
- `scripts/test-scale.mjs` — 1100 scored jobs + >300 newer jobs: MCP tools and jobs page keep working (`npm run test:scale -- <baseUrl>`)

## MCP rules

- Never put a user-sized id list in a PostgREST filter (URL limit ~1000 UUIDs → "Request headers too large"); page with `.range()` (Supabase returns ≤1000 rows per request) or chunk ids. `server.ts` has `pickJobIds` / `scoredJobIds` / `jobsByIds` for this.
- Tools never take `user_id`; identity comes only from the bearer token. Every query in `server.ts` must filter `.eq("user_id", userId)` (service role bypasses RLS, so this IS the boundary).
- `submit_scores` overwrites score/notes but keeps status + user_note; omitted cover_note is preserved.
- The 10 fictional demo jobs (`source = 'demo_seed'`) and `supabase/seed.sql` were removed on 2026-12-13 at the user's request (they were confused with real listings). The `is_demo` flag/UI remain but never trigger. Don't re-add demo data.
- `refresh_jobs` runs a collection if the last run started >30 min ago, otherwise only reports status.
- Auth = static bearer token: works in Claude Code (`--header`). Claude.ai / Desktop custom connectors need OAuth → not supported yet.

## Data & security rules

- `jobs` is global: authenticated users read; only service role writes. Dedupe via unique `url_fp` (URL hash, tracking params stripped, job-id params kept) and `ct_fp` (hash of `dedupeKey` = normalized company | normalized title, location/source-independent). Every collection run also calls `removeDuplicateJobs` (keeps tracked > direct ATS > oldest; never deletes a job in any user's `user_jobs`) and `markClosedJobs`. **Closed jobs are never deleted** (user's rule, 2026-12-13): direct-board jobs no longer listed get `closed_reason='delisted'` (cleared if the posting comes back), aggregator jobs >60 days old get `'expired'`; boards that lose >50% at once and partial SmartRecruiters fetches are skipped. The jobs page asks each user "Have you applied?": yes → `closed_answer='applied'`, status → applied (later stages kept), job moves to the History tab (`?view=history`, undoable); no → stays in the list, not asked again. MCP `list_new_jobs` skips closed jobs.
- `user_jobs` (PK `user_id, job_id`) holds score (1–10), fit_notes, cover_note, status, user_note — owner-only RLS, all editable.
- Statuses: `new, shortlisted, applied, interview, offer, rejected, archived` (text + CHECK).
- `scrape_runs`, `connector_credentials`: RLS on, no policies, no client grants → service role only.
- Connector tokens: store SHA-256 hex hash only (`token_hash` CHECK enforces 64 hex chars).
- Supabase project has **automatic API grants disabled** and **automatic RLS enabled**. Every new table needs explicit `GRANT`s (to `authenticated` and/or `service_role`, never `anon`) plus RLS policies in its migration. `service_role` gets SELECT/INSERT/UPDATE/DELETE only (no TRUNCATE).

## Next.js 16 gotchas (Cache Components is ON)

- Reading `cookies()`/session must be inside a `<Suspense>` boundary; pages are prerendered by default.
- Supabase Auth reads the clock, so `lib/supabase/server.ts` calls `await io()` after `cookies()` (fixes "Date.now() while prerendering").
- Server Components can't pass functions to Client Components or call client-module functions; share helpers via plain modules (e.g. `lib/mcp/connect-instructions.ts`).
- After a mutation in a Server Action, call `refresh()` from `next/cache` to re-render dynamic parts.
- The dev server exposes `/_next/mcp` (`get_errors`, `get_logs`) — use it to inspect dev errors.
- `new Date()`/`Math.random()` in a server render breaks prerendering.
- `middleware.ts` is now `proxy.ts` (exported `proxy` function). Proxy is for optimistic checks only.

## Status

- [x] Project scaffold, dependencies, landing page
- [x] Supabase schema + RLS + seed (not yet applied to a remote project)
- [x] Email/password Auth, proxy session refresh, protected dashboard
- [x] Job collection (~39 company boards + Himalayas + Jobicy + JSearch (LinkedIn/Shine/etc. via RapidAPI, 1 request per run) → ~95 India fresher/intern tech+product jobs; gig/annotation/graphic-design roles excluded) + dedupe + closed/stale marking (never deleted; ask-then-History) + GitHub Actions cron every 2h (50/50 MCP, 105/105 dashboard incl. signup, 8/8 collect, 11/11 scale, 27 unit tests)
- [x] MCP server + 7 tools, connector credentials, profile form, Connect Claude page (50/50 live tests; verified with MCP SDK client and Claude Code)
- [x] Jobs dashboard, editable notes, Kanban tracker, overview stats (52/52 functional tests + 50/50 MCP regression)
- [x] Resume upload (≤3, PDF/.txt) → keyword-detected skills/job areas as a jobs filter + in MCP get_profile
- [x] Deployed to Vercel (career-scout-pink.vercel.app) — migration 002 must be applied before deploying resume code

## Commands

- `npm test` — unit tests (collection rules + resume extraction)
- `npm run dev` — local dev server
- `npm run lint` — ESLint
- `npx tsc --noEmit` — type check
- `npm run build` — production build
- `npm run build && npx next start -p 3124` then `npm run test:dashboard -- http://localhost:3124` — UI + Server Action tests
- `npm run test:mcp -- http://localhost:3000` — live MCP + isolation tests (needs .env.local with service role key)
- `npm run test:collect -- http://localhost:3000` — closed/stale job marking, nothing deleted (plants + cleans temp jobs; runs 2 real collections)
- `npm run test:dashboard -- https://career-scout-pink.vercel.app` also works against a deployment (action ids are read from the live client chunks)
