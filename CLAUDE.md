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
- `supabase/seed.sql` — 10 FICTIONAL demo jobs (`source = 'demo_seed'`), never present as real openings
- `src/lib/supabase/client.ts` — browser client (anon key, RLS)
- `src/lib/supabase/server.ts` — server client acting as the signed-in user (RLS applies)
- `src/lib/supabase/admin.ts` — service-role client, `server-only`, bypasses RLS; trusted server code only
- `src/lib/supabase/proxy.ts` + `src/proxy.ts` — session refresh + optimistic redirects (Next 16 `proxy`, not middleware)
- `src/lib/auth.ts` — `requireUser()` DAL; call in every protected page/action/route handler
- `src/app/(auth)/` — login, signup, Server Actions (`login`, `signup`, `logout`)
- `src/app/auth/callback/route.ts` — email confirmation handler
- `src/app/dashboard/` — protected dashboard (placeholder cards)

## Data & security rules

- `jobs` is global: authenticated users read; only service role writes. Dedupe via unique `url_fp` (normalized URL hash) and `ct_fp` (company|title|location hash).
- `user_jobs` (PK `user_id, job_id`) holds score (1–10), fit_notes, cover_note, status, user_note — owner-only RLS, all editable.
- Statuses: `new, shortlisted, applied, interview, offer, rejected, archived` (text + CHECK).
- `scrape_runs`, `connector_credentials`: RLS on, no policies, no client grants → service role only.
- Connector tokens: store SHA-256 hex hash only (`token_hash` CHECK enforces 64 hex chars).
- Supabase project has **automatic API grants disabled** and **automatic RLS enabled**. Every new table needs explicit `GRANT`s (to `authenticated` and/or `service_role`, never `anon`) plus RLS policies in its migration. `service_role` gets SELECT/INSERT/UPDATE/DELETE only (no TRUNCATE).

## Next.js 16 gotchas (Cache Components is ON)

- Reading `cookies()`/session must be inside a `<Suspense>` boundary; pages are prerendered by default.
- `new Date()`/`Math.random()` in a server render breaks prerendering.
- `middleware.ts` is now `proxy.ts` (exported `proxy` function). Proxy is for optimistic checks only.

## Status

- [x] Project scaffold, dependencies, landing page
- [x] Supabase schema + RLS + seed (not yet applied to a remote project)
- [x] Email/password Auth, proxy session refresh, protected dashboard
- [ ] Job collection + dedupe + GitHub Actions cron
- [ ] MCP server + tools
- [ ] Dashboard (jobs, scores, editable notes, application tracker)
- [ ] Deploy to Vercel

## Commands

- `npm run dev` — local dev server
- `npm run lint` — ESLint
- `npx tsc --noEmit` — type check
- `npm run build` — production build
