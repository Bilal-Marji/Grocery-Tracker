# Grocery Tracker

**Groceries** is a household app that keeps an estimated grocery inventory, learns how fast each
item is used, and keeps a living shopping list for the weekly trip. Installed on iPhone from Safari
(Add to Home Screen); no App Store, no ads, no analytics.

Anyone can use it at https://app.grocerytrack.workers.dev, or run their own copy (see
[Run your own copy](#run-your-own-copy)).

Latest release: [v0.1.0-alpha](https://github.com/Bilal-Marji/Grocery-Tracker/releases/tag/v0.1.0-alpha) · [Changelog](CHANGELOG.md)

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/welcome/today-dark.webp"><img src="public/welcome/today-light.webp" width="200" alt="Today screen"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/welcome/pantry-dark.webp"><img src="public/welcome/pantry-light.webp" width="200" alt="Pantry screen"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/welcome/list-dark.webp"><img src="public/welcome/list-light.webp" width="200" alt="Grocery list"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="public/welcome/trip-dark.webp"><img src="public/welcome/trip-light.webp" width="200" alt="Shopping trip"></picture>
</p>

**Stack:** React + Vite + TypeScript + Tailwind (installable PWA) · Supabase (Postgres, Row Level
Security, email + password auth with emailed 6-digit codes, Realtime) · Cloudflare Workers static-assets hosting. All free tiers.

## Status

What works today:

- **Today:** the next trip, quick checks and the shopping list at a glance.
- **Pantry:** swipe or tap to log bought, used, running low and all gone, with undo. Logs made
  offline wait on the phone and send themselves later. Items have a brand, usual store, several
  package sizes, importance and shelf life.
- **Shopping list:** fills itself with what's low, out or predicted to run out, plus anything added
  by hand. Trips: start at a store, tick items, review amounts, sizes and prices, finish.
- **Predictions:** learns how fast the household uses each item, estimates what's left between
  updates, flags "buy soon", keeps close calls on the list and asks about them, and quick checks
  (Plenty / A little / None) settle the uncertain ones.
- **Prices:** price per L, kg or each from your own trips, the cheapest store, and what you last paid.
- **Households:** invite link or 8-letter code; the owner or an admin approves each join request.
  Owner, admins and members; edit settings, leave, or delete your account.
- **Feels like an iPhone app:** follows the phone's text size (within limits that keep every screen
  in shape), light and dark mode, Reduce Motion (the phone's setting or a per-phone switch), sounds
  that respect the silent switch, a loading skeleton and launch screens, and it keeps working offline.
- **Public pages:** a welcome page, a Privacy Policy (`/privacy`) and Terms of Use (`/terms`).

**Accounts:** open sign-up. Anyone can create an account with email + password; a 6-digit code
emailed to them confirms the address, and **Forgot password** emails a code to reset it. A
Cloudflare Turnstile check and per-network rate limits keep scripts out (see
[On each iPhone](#4-on-each-iphone) for joining a household).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server at http://localhost:5173 (needs `.env.local`) |
| `npm test` | Unit tests plus database/RLS tests (real migrations in in-process Postgres via PGlite, no Docker) |
| `npm run test:watch` | The same tests, rerun on every save |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run icons` | Regenerate app icons from `public/favicon.svg` |
| `npm run launch-images` | Regenerate the iPhone launch images in `public/launch` from the loading skeleton (needs `npm run dev` running and `npm install` in `trailer/`) |
| `npm run db:push` | Apply `supabase/migrations` to the linked Supabase project |
| `npx supabase config push` | Apply `supabase/config.toml` (auth settings, email templates) to the linked project |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` from the linked project |
| `npm run deploy` | Test, build, secret-scan and upload to Cloudflare |

## Layout

```
src/domain/       pure logic, no I/O: stock, forecasting, the list, low lines, prices, schedule
src/data/         household data hook (Supabase + Realtime), offline outbox, trip and price data
src/pantry/       pantry screen, item sheet and form, staples setup, quick checks
src/list/         shopping list and trips
src/household/    Today, household settings, invites and join requests
src/auth/         sign-in and sign-up, password rule, Turnstile check
src/welcome/      the welcome page people see before they sign in
src/legal/        Privacy Policy and Terms of Use (text and page)
src/lib/          Supabase client, friendly errors, app updates, sounds, text size, Reduce Motion, page routes
src/ui/           shared iOS-style components, including the loading skeleton
src/worker/       tiny Worker that runs only for `/` so the welcome page can be found by search engines
src/dev/          dev-only previews with sample data (?preview=app, login, setup, launch, ...)
public/           icons, launch images (launch/), welcome screenshots, _headers (CSP and security headers)
scripts/          deploy secret scan (check-dist.mjs) and the launch image generator
supabase/         config.toml, SQL migrations (schema, RLS, RPCs, limits) and email templates (templates/)
tests/db/         RLS, limit and RPC tests against the real migrations (PGlite, no Docker)
trailer/          Remotion project for the app trailer
.github/workflows CI (typecheck, tests, build) and the Supabase keep-alive
PRODUCT.md        who the app is for and the product rules
DESIGN.md         the design system: colours, type, motion, components
```

## Data model in one paragraph

Everything belongs to a `household`. `inventory_event` is append-only: purchases, uses, counts,
"finished", "running low", "plenty" (at least enough, never a made-up count), discards and "this
lasted N days" reports. Stock is computed from events; mistakes are undone with a `void` event,
never edited. The shopping list is derived in the app; only per-trip user choices (`list_override`:
pin, dismiss, adjust quantity) are stored, one row per item per trip, so duplicates cannot happen.
Writes that touch several rows go through one database call each, so they save completely or not
at all: `add_items` and `save_item` (an item with its sizes and starting state), `finish_trip`, and
the membership calls. RLS limits every row to household members, Postgres enforces per-person rate
limits on adding and changing rows and caps on everything a household can grow, and the anonymous
role can only call `keepalive()`.

## One-time setup

### 1. Supabase

1. Create an account at https://supabase.com and a **New project** (Free plan). Save the database
   password in your password manager.
2. In a terminal in this folder: `npx supabase login`, then
   `npx supabase link --project-ref <project-ref>` (the ref is in the project URL).
3. `npx supabase db push` (or `npm run db:push`) to create the tables and policies.
4. **Custom SMTP (required for sign-up and password reset; do it before step 5):** Supabase's
   built-in mailer only sends to members of your Supabase team, so anyone else would never get their
   code. Set your own sender
   under **Authentication > Emails > SMTP Settings**. For Gmail: host `smtp.gmail.com`, port `465`,
   username = your Gmail address, password = a Google **app password** (Google Account > Security >
   2-Step Verification > App passwords), not your normal password. Then, under **Authentication >
   Rate Limits**, set emails per hour to 20 (Gmail sends about 500 a day). `config push` does not set
   this one, because the SMTP settings live in the dashboard, not in `config.toml`.
5. `npx supabase config push` to apply the auth settings in `supabase/config.toml`: sign-up on,
   email confirmation by a 6-digit code that lasts 10 minutes, an 8+ character password with letters
   and digits, sign-in and code-check rate limits, and the email templates in `supabase/templates`
   (confirm signup, reset password).
6. **Turnstile (the "not a robot" check):** in Cloudflare, create a Turnstile widget in **Managed**
   mode for the app's hostname and put its site key in `src/auth/turnstile.ts`. Deploy that build
   first, then in Supabase turn on **Authentication > Attack Protection > CAPTCHA protection**
   (Turnstile) and paste the widget's **secret** key. In that order: once Supabase requires the
   check, any app that doesn't send it can't sign anyone in.
7. **Project Settings > API Keys:** copy the Project URL and the **publishable** key into
   `.env.local` (see `.env.example`). Never use the secret / service_role key in the app.

### 2. Cloudflare (Workers static assets, the successor to Pages)

Live at `https://app.grocerytrack.workers.dev`: the worker is named `app` in `wrangler.toml`, and
the account subdomain is set in the dashboard under **Workers & Pages > Your subdomain > Change**.

1. `npx.cmd wrangler login` once (click Allow in the browser).
2. `npm.cmd run deploy` for every release: runs tests, builds with `.env.local`, refuses to
   continue if the build contains a secret key (`scripts/check-dist.mjs`), then uploads `dist/`
   with `wrangler deploy`. `public/_headers` adds a strict CSP and keeps search engines out of
   everything except the welcome page, Privacy Policy and Terms of Use (the welcome page through a
   tiny Worker, `src/worker/edge.ts`, that runs only for `/`).

(`npx.cmd` / `npm.cmd` for Windows PowerShell set to block `.ps1` scripts; elsewhere plain `npx` /
`npm` work.)

### Going live with a release

Run these in order whenever a release changes the database or auth settings:

1. `npx supabase db push` to apply new migrations in `supabase/migrations`.
2. `npx supabase config push` to apply auth settings and email templates from
   `supabase/config.toml` and `supabase/templates`.
3. `npm run deploy` to test, build and upload the app.

### 3. Keep-alive secrets (optional safety net)

Supabase pauses a free project after a week without activity. The keep-alive workflow pings the
database once a day so quiet weeks (holidays) don't pause it. It also switches itself back on each
run, because GitHub turns off scheduled workflows in a public repo after 60 days without a commit.
It skips the ping until these two secrets are set (the publishable key only, never the secret key):

```
gh secret set SUPABASE_URL
gh secret set SUPABASE_PUBLISHABLE_KEY
```

### 4. On each iPhone

Open the app address in **Safari** > Share > **Add to Home Screen** > open it from the
home screen > **Create account** with email + password, then type the 6-digit code from the
confirmation email (let Keychain save the password). Forgot it later? **Forgot password** emails a
code to set a new one.

The first person creates the household. To add someone, any member opens the **Household** tab >
**Invite Someone** > **Share** and sends the invite link or the 8-letter code (valid for 7 days).
The other person opens the link, or enters the code, after creating their account; that sends a
join request, and the owner or an admin approves it.

## Run your own copy

Follow [One-time setup](#one-time-setup) with your own Supabase project and Cloudflare account,
then change the places that point at this one:

- `wrangler.toml`: the worker `name` (it becomes part of your address).
- `supabase/config.toml`: `site_url` and `additional_redirect_urls` to your address.
- `public/_headers`: the Supabase address in the Content-Security-Policy `connect-src` (both the
  `https://` and `wss://` one) to your project's URL, or the browser blocks every call to it.
- `src/auth/turnstile.ts`: your Turnstile site key (or set `VITE_TURNSTILE_SITE_KEY` in `.env.local`).
- `src/legal/documents.tsx`: the contact email, and the Privacy Policy and Terms of Use, which are
  written for this copy and for Ontario, Canada. They have to describe whoever runs yours.

## Licence

Groceries is free software under the [GNU Affero General Public License v3.0 or later](LICENSE).
You can use, change and share it. If you share it, changed or not, include the source code under
the same licence. That also applies to running a changed copy as a website or service for other
people: offer them your changed source code.
