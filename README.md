# CareerScout

Job discovery, job ranking and application tracking for early-career job seekers in India.

- **Demo video:** [Watch on Loom](https://www.loom.com/share/9bece7509f4c45bf90adf62b1c68bbf1)
- **Live app:** [career-scout-pink.vercel.app](https://career-scout-pink.vercel.app)
- **GitHub repo:** [github.com/KarunyaKalk/CareerScout](https://github.com/KarunyaKalk/CareerScout)

## What it does

- Collects fresher and internship jobs in India (software, data, product, design, marketing) from about 40 company career pages and several job sites. Collection runs every 2 hours.
- Removes duplicate listings and marks closed ones. Closed jobs are kept, and the app asks whether you applied.
- Lets you upload up to 3 resumes. Each resume's detected skills and job areas can be used as a jobs filter.
- Tracks applications on a Kanban board (new → shortlisted → applied → interview → offer).

## How Claude fits in

The app itself has no AI: no model calls and no AI API keys. Your own Claude connects to CareerScout's MCP server and does the scoring. It reads your profile and resumes, scores each new job from 1 to 10, writes fit notes and cover notes, and saves them back. You can edit everything Claude writes in the app.

Set up the connection on the **Connect Claude** page in the dashboard.

| MCP tool | Purpose |
| --- | --- |
| `get_profile` / `save_profile` | Read or update your profile, preferences and resumes |
| `list_new_jobs` | Jobs you haven't scored yet |
| `submit_scores` | Save scores, fit notes and cover notes |
| `search_jobs` | Search stored jobs |
| `update_application` | Set application status and notes |
| `refresh_jobs` | Start a job collection |

## Tech stack

Next.js (App Router) + TypeScript + Tailwind CSS, Supabase (Postgres, Auth, row-level security), MCP SDK (Streamable HTTP), Vercel, GitHub Actions cron.

## Run locally

1. Copy `.env.example` to `.env.local` and fill in your Supabase values.
2. Apply the SQL files in `supabase/migrations/` in order.
3. Run `npm install`, then `npm run dev`.

Tests: `npm test` runs the unit tests. `npm run test:mcp -- <url>`, `npm run test:dashboard -- <url>` and `npm run test:scale -- <url>` run live end-to-end tests.
