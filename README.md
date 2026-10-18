# Grocery Tracker

Private household app that keeps an estimated grocery inventory, learns how fast each item is used,
and keeps a living shopping list for the weekly trip. Installed on iPhone from Safari
(Add to Home Screen); no App Store.

**Stack:** React + Vite + TypeScript + Tailwind (installable PWA) · Supabase (Postgres, Row Level
Security, email + password auth, Realtime) · Cloudflare Workers static-assets hosting. All free tiers.

## Status

**Phase 0 (foundation):** sign-in, household creation, invites, full database schema with RLS,
PWA shell, CI. Inventory, quick logging and the automatic list come in Phase 1 and 2.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server at http://localhost:5173 (needs `.env.local`) |
| `npm test` | Unit tests plus database/RLS tests (real migrations in in-process Postgres via PGlite, no Docker) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build into `dist/` |
| `npm run icons` | Regenerate app icons from `public/favicon.svg` |
| `npm run db:push` | Apply `supabase/migrations` to the linked Supabase project |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` from the linked project |
| `npm run deploy` | Test, build, secret-scan and upload to Cloudflare |

## Layout

```
src/domain/       pure logic, no I/O (schedule math now; stock + forecasting next)
src/household/    household data access and screens
src/auth/         session + sign-in
src/ui/           shared iOS-style components
supabase/         config.toml and SQL migrations (schema, RLS, RPCs)
tests/db/         RLS and constraint tests against the real migrations
.github/workflows CI (typecheck, tests, build) and the Supabase keep-alive ping
```

## Data model in one paragraph

Everything belongs to a `household`. `inventory_event` is append-only: purchases, uses, counts,
"finished", "running low", discards and "this lasted N days" reports. Stock is computed from
events; mistakes are undone with a `void` event, never edited. The shopping list is derived in the
app; only per-trip user choices (`list_override`: pin, dismiss, adjust quantity) are stored, one
row per item per trip, so duplicates cannot happen. RLS limits every row to household members,
and the anonymous role can only call `keepalive()`.

## One-time setup

### 1. Supabase

1. Create an account at https://supabase.com and a **New project** (Free plan). Save the database
   password in your password manager.
2. **Authentication > Sign In / Providers:** turn **off** "Allow new users to sign up".
   (`supabase/config.toml` also sets this, plus a 10+ character password with letters and digits.)
3. In a terminal in this folder: `npx supabase login`, then
   `npx supabase link --project-ref <project-ref>` (the ref is in the project URL).
4. `npm run db:push` to create the tables and policies.
5. **Authentication > Users > Add user > Create new user** for each person (tick auto-confirm).
6. **Project Settings > API Keys:** copy the Project URL and the **publishable** key into
   `.env.local` (see `.env.example`). Never use the secret / service_role key in the app.

### 2. Cloudflare (Workers static assets, the successor to Pages)

Live at `https://grocery-tracker.<account-subdomain>.workers.dev` (config in `wrangler.toml`; the
account subdomain is set in the dashboard under **Workers & Pages > Your subdomain > Change**).

1. `npx.cmd wrangler login` once (click Allow in the browser).
2. `npm.cmd run deploy` for every release: runs tests, builds with `.env.local`, refuses to
   continue if the build contains a secret key (`scripts/check-dist.mjs`), then uploads `dist/`
   with `wrangler deploy`. `public/_headers` adds a strict CSP and `noindex`.

(`npx.cmd` / `npm.cmd` because this PC's PowerShell blocks `.ps1` scripts.)

### 3. Keep-alive secrets (optional safety net)

```
gh secret set SUPABASE_URL
gh secret set SUPABASE_PUBLISHABLE_KEY
```

### 4. On each iPhone

Open the `*.workers.dev` address in **Safari** > Share > **Add to Home Screen** > open it from the
home screen > sign in (let Keychain save the password). The owner creates the household, then
invites the other person's email under "Invite someone"; they see the invitation after signing in.
