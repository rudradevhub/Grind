# Grind — Personal Life OS

A calm daily system for habits, tasks, water, journalling, focus and reading.

Open it in the morning and you should understand your day in three seconds. Open
it at night and you should understand how the day went. Nothing else on the home
screen competes with that.

---

## Contents

- [What it does](#what-it-does)
- [Feature status](#feature-status) — including what is *not* possible in a browser
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Setup](#setup) — **start here**
- [Local development](#local-development)
- [Environment variables](#environment-variables)
- [Database](#database)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security checklist](#security-checklist)
- [Project structure](#project-structure)
- [Design system](#design-system)
- [Future work](#future-work)

---

## What it does

**Today.** A greeting, one completion score, and your habits as a one-tap list.
Water, tasks and the journal sit below on mobile and in a right rail on desktop.

**Habits.** Three kinds cover everything:

| Kind | Example | Behaviour |
|---|---|---|
| `binary` | Pray, College work | Done / not done |
| `quantity` | Water 4L, Sleep 7h, Instagram under 25m, Read 20 pages | A number against a target, in one of two directions |
| `avoid` | No junk food, No alcohol | Kept / broken |

and three schedules cover every cadence: every day, specific weekdays, or *N*
times a week (Gym 6×) where any days count.

Sleep and screen time are not bespoke features — they are `quantity` habits whose
`direction` is `at_least` and `at_most` respectively. That is why you can rename,
retarget or delete them like anything else.

**Sub-trackers that feed habits.** Water, gratitude, reading and focus each have
a richer tracker, and each fills in its habit automatically. Logging a 45-minute
focus session moves "Productive work" with no second step. Writing three
gratitude lines completes the gratitude habit.

**Tasks.** Separate from habits, deliberately. Priorities, due dates, categories,
notes, subtasks one level deep, recurrence, and Today / Upcoming / All views.

**Goals** group habits and tasks and show combined progress. Entirely optional.

**Calendar** colours every day by how it went — and leaves untouched days blank
rather than red.

**Insights** covers completion rates, streaks, weekday patterns and per-tracker
trends. **Weekly review** turns that into wins, one or two things worth a look,
and a prompt for next week.

**Rest days, pauses and vacation mode** exist because a habit system that only
lets you succeed or fail turns a deliberate recovery day into a broken streak.

---

## Feature status

Being honest about this matters more than a longer feature list.

### Implemented

Email/password auth · password reset · onboarding · habits (all kinds and
schedules) · rest days · vacation mode · pause/archive · water tracker with
per-entry history · tasks with subtasks and recurrence · goals · journal and
gratitude · focus timer with session history · reading tracker · calendar ·
insights · weekly review · streaks and consistency · daily score · light/dark/system
themes · reduced motion · global search and quick add · JSON and CSV export ·
account deletion · installable PWA · offline reads and writes with a sync queue ·
realtime cross-device sync · row-level security.

### Partially implemented

**Notifications.** The app can raise a notification *while it is open* (a focus
session ending, for example), after you grant permission in Settings. The
`reminders` table and per-habit reminder fields exist and are wired through the
schema.

**Offline.** Reads are fully offline once the app has loaded once. Writes queue
in a durable outbox and replay on reconnect. What is *not* offline is the very
first load on a new device, which needs the network to fetch the app and your
data.

### Requires native integration — deliberately not faked

- **Automatic Instagram / phone screen time.** No browser API exposes this on iOS
  or Android. Screen time is a manual `quantity` habit with quick-entry buttons.
  It is modelled so a native shim could write the same rows later.
- **Automatic sleep, steps or heart rate.** Needs Apple HealthKit or Google Fit,
  which are native-only.
- **Reminders that fire when the app is fully closed.** Needs the Web Push
  protocol plus a push server holding VAPID keys, and on iOS the app must be
  installed to the home screen. The scheduling model is in the database; the
  delivery half is not built.

Nothing in the app pretends to do any of these.

---

## Architecture

### The one decision everything follows from

**The browser talks to Postgres directly, and Row Level Security is the
authorization layer.**

There are no hand-written API routes that re-check ownership. Every table has
policies of the form `user_id = auth.uid()`, enforced inside the database. The
alternative — server actions using a service-role key — means every single
mutation needs a manual ownership check, and *one* forgotten check silently leaks
another user's data. With RLS, leakage is the default *failure*, not the default
success.

Consequences worth knowing:

- The anon key ships to the browser. That is fine and intended: it grants nothing
  on its own.
- `supabase/migrations/0002_rls.sql` is the security boundary of this
  application. Do not skip it, and read it before changing it.
- `tests/rls/isolation.test.ts` proves the boundary holds, using two real
  accounts and real JWTs.

### Offline works because every write is idempotent

Primary keys are **generated on the client**, and every write is an upsert —
either on the id, or on a natural key like `(habit_id, date)`.

That single property is what makes an offline queue tractable rather than a
distributed-systems project:

- A queued mutation can be replayed any number of times and produce the same row.
- Two devices offline at once can both invent an id for "water habit, 31 August";
  the database rejects the second on the unique constraint and returns the
  surviving row, and the client reconciles by natural key.
- Conflicts resolve last-write-wins per row, which is correct for one human on
  several devices.

The queue is mirrored to `localStorage` on every change, so closing the tab
mid-flight loses nothing. A write that fails *permanently* (a constraint
violation, an RLS denial) is dropped and surfaced rather than left at the head of
the queue where it would block everything behind it.

### Derived data is computed, not stored

There is **no `daily_summaries` table**, despite it being a natural thing to add.
Scores, streaks, consistency and analytics are all computed from raw rows at read
time.

A year of one person's tracking is a few thousand rows; the whole derivation is a
handful of linear passes, well under a frame. A materialised summary would add a
second write path that can silently drift out of sync with the truth, and every
bug in it would look like "the app is lying about my streak".

### Rendering

Next.js App Router. Server components handle exactly one thing: resolving the
signed-in user so a signed-out visitor never sees a frame of the dashboard.
Everything else is client-side against an in-memory dataset, because this app
lives or dies on habit toggles feeling instant, and a server round trip per tap
would not.

```
Browser
├─ middleware.ts ────────────── refreshes the auth cookie, gates routes
├─ (app)/layout.tsx ─────────── server-side getUser(), then:
│  └─ DataProvider ─────────── loads the dataset, owns the outbox + realtime
│     ├─ localStorage cache ─── instant cold-start paint, offline reads
│     ├─ outbox queue ───────── offline writes, replayed on reconnect
│     └─ realtime channel ───── cross-device sync
└─ lib/domain/* ─────────────── pure functions: dates, habits, streaks,
                                score, analytics, tasks. No React, no network.
```

`lib/domain` has no framework dependencies at all, which is why 123 tests run
against it in under a second without a browser or a database.

---

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router) | Routing, middleware auth gate, Vercel deploy |
| Language | TypeScript, `strict` + `noUncheckedIndexedAccess` | |
| UI | React 19, Tailwind CSS v4 | |
| Backend | Supabase — Postgres, Auth, Realtime, RLS | One service for the three things this needs |
| Tests | Vitest | |
| Icons | lucide-react, imported individually | Keeps 6,000 unused icons out of the bundle |
| Validation | Zod | Auth forms only |

**Deliberately not used:** no chart library (the charts are ~120 lines of inline
SVG), no drag-and-drop library (reordering uses accessible up/down buttons), no
date library (the date logic is local-day arithmetic that a generic library gets
subtly wrong), no PWA plugin (the service worker is 100 lines and its caching
policy needs to be narrow), no state-management library.

Total runtime dependencies: **7**.

---

## Setup

You need a Supabase project. It is free and takes about five minutes.

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) and sign in.
2. **New project.** Pick a name, a strong database password (save it), and the
   region closest to you.
3. Wait for provisioning to finish.

### 2. Run the migrations

In the Supabase dashboard, open **SQL Editor → New query**, then run these two
files **in order**, pasting the whole contents of each:

1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_rls.sql`

> **Do not skip the second file.** It is the entire authorization layer. Without
> it every user can read every other user's data.

### 3. Configure auth

**Authentication → Providers → Email**: make sure Email is enabled.

**Authentication → URL Configuration**:

- *Site URL*: `http://localhost:3000` for now (change to your real domain after
  deploying).
- *Redirect URLs*: add both
  - `http://localhost:3000/auth/callback`
  - `https://your-domain.com/auth/callback` (once you have one)

If you leave "Confirm email" on (the default), signing up sends a confirmation
link and the app tells the user to check their inbox. For a personal project you
may prefer to turn it off under **Authentication → Sign In / Providers** so
sign-up logs you straight in.

### 4. Add your keys locally

**Project Settings → API**, then:

```bash
cp .env.example .env.local
```

Fill in:

```
NEXT_PUBLIC_SUPABASE_URL=https://<your-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<the anon / public key>
```

Leave `SUPABASE_SERVICE_ROLE_KEY` empty unless you are running the isolation
tests. Never put it in a deployed environment.

### 5. Run it

```bash
npm install
npm run dev
```

Open <http://localhost:3000>, create an account, and walk through onboarding.

If the app redirects you to `/setup`, the environment variables have not been
picked up — restart the dev server, since they are read at build time.

---

## Local development

```bash
npm run dev        # dev server on :3000
npm run build      # production build
npm start          # serve the production build
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm run icons      # regenerate PWA icons from scripts/generate-icons.mjs
```

---

## Environment variables

| Variable | Where | Required | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | yes | Safe to expose |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | client + server | yes | Safe to expose; protected by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | tests only | no | **Bypasses RLS.** Never deploy it, never commit it. Used only to create and delete throwaway users in the isolation suite. |

`.env.local` and every `.env*.local` are gitignored.

---

## Database

14 tables, all owned by `auth.users` with `on delete cascade`.

```
profiles            one per account: name, timezone, theme, week start,
                    score visibility, vacation window
habits              name, icon, colour, kind, direction, target, unit,
                    schedule, weekly target, special_kind, pause/archive
habit_entries       one row per habit per local day (value, skipped, note)
water_entries       one row per drink, with a timestamp
tasks               self-referencing parent_id for subtasks; recurrence
task_categories
goals / goal_links  links to either a habit or a task, never both
journal_entries     one per day: reflection, mood, energy
gratitude_entries   one per line, positions 1..3
focus_sessions
books / reading_sessions
reminders
```

**`special_kind`** is the mechanism behind the integrated sub-trackers. A habit
marked `water`, `gratitude`, `reading` or `focus` derives its daily value from
the matching tracker instead of from `habit_entries`. At most one live habit per
kind, per user, enforced by a partial unique index.

**Dates.** Every dated row stores a plain `date`, resolved to the user's *local*
day on the client. "Did I pray today?" is a question about the wall clock in
front of the user, and storing a timestamp would make the answer change when they
travel.

### Notes on the schema

- Ownership rules that `CHECK` cannot express (a subtask's parent must belong to
  the same user, one level deep) are enforced by triggers.
- Child tables also verify parentage in their RLS `WITH CHECK`. Without that, a
  user could insert a row *they own* that points at someone else's habit — and
  because `unique (habit_id, date)` is global, that would block the rightful
  owner from ever logging that habit that day.
- `delete_own_account()` is `SECURITY DEFINER` and takes the user id from the
  JWT, never from an argument, so it can only ever delete the caller.

---

## Testing

```bash
npm test
```

**123 unit tests** over the domain layer, run in about a second:

| File | Covers |
|---|---|
| `dates.test.ts` | Local-day parsing (the UTC-midnight trap), month/leap arithmetic, week starts, calendar grids |
| `habits.test.ts` | Every habit kind and direction, weekly frequency logic, skips, vacation, derived values |
| `streaks.test.ts` | Streak counting, the forgiveness rules, weekly streaks, consistency |
| `score.test.ts` | Partial credit, dropped components, rating bands, empty days |
| `tasks.test.ts` | Buckets, ordering, reordering, recurrence including drift and clamping |
| `quickparse.test.ts` | Natural-language entry, including what it must *refuse* to parse |
| `export.test.ts` | CSV escaping and spreadsheet formula-injection defence |

**45 data-isolation tests** in `tests/rls/isolation.test.ts` run only when you
give them a database. They create two real accounts and, holding a genuine signed
JWT as user A, attempt to read, update, delete and re-parent user B's rows across
every table — plus anonymous access and account deletion.

```bash
NEXT_PUBLIC_SUPABASE_URL=... \
NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
SUPABASE_SERVICE_ROLE_KEY=... \
npm test
```

Point them at a **development** project: they create and delete users. When the
keys are absent the suite prints a loud banner and skips — a security suite that
silently no-ops is worse than none.

---

## Deployment

### GitHub

```bash
git init
git add .
git commit -m "Grind: personal life OS"
git branch -M main
git remote add origin git@github.com:<you>/<repo>.git
git push -u origin main
```

`.gitignore` already excludes `.env.local`. Verify with `git status` before your
first push that no `.env` file is staged.

### Vercel — from the terminal (fastest, no GitHub needed)

The CLI is already a dev dependency of nothing — use it via `npx`. Run these from
the project root:

```bash
npx vercel login          # opens a browser; pick GitHub / email
npx vercel link           # create a new project when asked
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production
npx vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
npx vercel --prod
```

The two `env add` commands prompt for the value — paste the same ones from your
`.env.local`. Repeat with `preview` instead of `production` if you want preview
deploys to work too.

Do **not** add `SUPABASE_SERVICE_ROLE_KEY` to any environment.

### Vercel — from the dashboard (if you prefer GitHub)

1. [vercel.com](https://vercel.com) → **Add New → Project** → import the repo.
2. Framework preset: Next.js (detected automatically). No build overrides needed.
3. **Environment Variables** — add to Production *and* Preview:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Deploy.

### After the first deploy

Back in Supabase → **Authentication → URL Configuration**:

- Set *Site URL* to `https://your-app.vercel.app`
- Add `https://your-app.vercel.app/auth/callback` to *Redirect URLs*

Password reset and email confirmation links will not work until you do this.

### Installing it on a phone (no app store)

Grind is a **PWA**, which is the answer to "how do I get this on my phone without
the Play Store". Once deployed, the browser installs it: real icon on the home
screen, opens in its own window with no browser chrome, works offline.

**Android** (Chrome, Brave, Edge, Samsung Internet)
1. Open your deployed `https://…` URL.
2. Menu (⋮) → **Install app** / **Add to Home screen**.

**iPhone / iPad** — must be **Safari**. Chrome and Brave on iOS cannot install
PWAs; that is an Apple restriction, not a bug here.
1. Open the URL in Safari.
2. Share (□↑) → **Add to Home Screen**.

**Desktop** (Chrome, Edge, Brave): an install icon appears in the address bar.

Anyone you send the URL to can do the same, on any number of devices. They sign
up and get their own account; RLS keeps the data separate.

#### It must be HTTPS

Service workers — and therefore installing and offline — only run in a *secure
context*. That means `https://` or `localhost`, and nothing else:

| How you open it | UI works | Installable / offline |
|---|---|---|
| `localhost:3000` (dev) | yes | no — the SW is disabled in dev on purpose |
| `localhost:3000` (`npm run build && npm start`) | yes | yes |
| `http://192.168.x.x:3000` from your phone | yes | **no** — plain HTTP is not a secure context |
| Your deployed `https://…` URL | yes | yes |

So testing on a phone over your LAN is fine for checking layout, but the install
prompt will never appear there. Deploy to test the PWA properly.

> Typing a bare `192.168.x.x:3000` into Chrome or Brave gets auto-upgraded to
> `https://`, which the dev server does not speak — that is the
> `ERR_SSL_PROTOCOL_ERROR`. Type the `http://` prefix explicitly.

### Sharing it with friends

Nothing further is required. Send them the URL; they sign up, get their own empty
account, and walk through their own onboarding. RLS keeps every account's data
separate. Before you share it, run the isolation suite against your real project
once.

---

## Security checklist

| Item | Status |
|---|---|
| Authentication | Supabase Auth, email + password, PKCE flow |
| Session storage | httpOnly, `sameSite=lax`, `secure` in production cookies |
| Session verification | `getUser()` everywhere (revalidates the JWT); never `getSession()` for an authorization decision |
| Authorization | Postgres RLS on all 14 tables, `enable` + **`force`** |
| Ownership of child rows | Verified in `WITH CHECK` policies and triggers |
| Anonymous access | Revoked on all tables and functions |
| Input validation | Zod on auth forms; `CHECK` constraints on every table |
| XSS | No `dangerouslySetInnerHTML` outside the theme bootstrap script, which contains no user data. React escapes everything else |
| CSRF | No cookie-authenticated state-changing endpoints of our own; Supabase uses bearer tokens |
| Open redirect | `next` and `redirectTo` parameters are rejected unless they are relative paths |
| Account enumeration | Login and password-reset messages are deliberately non-specific |
| Formula injection | CSV export escapes leading `= + - @` |
| Secrets | Only the anon key reaches the browser; service-role key is test-only and gitignored |
| Security headers | `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` |
| Service worker | Never caches Supabase responses or `/auth/*` — a cached user-specific response could be served to the wrong account |
| Local data | Cache and outbox are namespaced per user id and wiped on sign-out |
| Rate limiting | Supabase's built-in auth rate limits; surfaced as a friendly message |

Two things you should be aware of rather than assume:

- **Rate limiting on data writes** is whatever your Supabase plan provides. There
  is no application-level throttle.
- **No error-reporting service is wired up.** Errors go to the browser console
  only. That is a privacy choice — adding Sentry would send this user's data
  off-device — but it does mean production issues are invisible to you unless
  someone reports them.

---

## Project structure

```
src/
├─ app/
│  ├─ (app)/              authenticated screens; layout resolves the user
│  ├─ (auth)/             login, register, forgot, reset
│  ├─ auth/callback/      PKCE code exchange (route handler)
│  ├─ onboarding/         3-screen wizard, its own shell
│  ├─ setup/              shown when the backend is not configured
│  ├─ globals.css         design tokens, base styles, utilities
│  └─ error.tsx           last line of defence against a blank screen
├─ components/
│  ├─ ui/                 Button, Card, Field, Sheet, Progress, Toast, Bits
│  ├─ layout/             AppShell (sidebar + tab bar), PageHeader
│  ├─ habits/ tasks/ water/ journal/
│  ├─ charts/             inline-SVG trend and weekday charts
│  ├─ command/            quick add, command palette
│  └─ system/             theme bootstrap, service-worker registration
├─ lib/
│  ├─ domain/             pure logic — no React, no network, fully tested
│  ├─ store/              DataProvider, actions, outbox, cache, reducers
│  ├─ supabase/           browser / server / middleware clients
│  └─ auth/               form validation and error copy
├─ middleware.ts
supabase/migrations/      0001 schema, 0002 RLS
tests/                    domain unit tests + RLS isolation suite
scripts/generate-icons.mjs
public/                   manifest, service worker, offline page, icons
```

Screens are split into a thin `page.tsx` (metadata, Suspense) and a
`*Screen.tsx` client component, so no file is a 2,000-line component.

---

## Design system

Defined once in `src/app/globals.css` as CSS custom properties, bound to Tailwind
via `@theme inline`.

**Colour.** Monochrome chrome; semantic colour only where it carries meaning —
green for done, blue for water, amber for streaks, red for broken. Primary
buttons are ink on paper, not a brand blue. Habit accent colours tint a 16px icon
and never a whole card.

**Dark mode is designed, not inverted.** Light sits on a warm off-white so it
reads as paper; dark sits on a cool near-black, because warm dark greys look
muddy at low luminance. Surfaces step *up* toward the viewer in dark and *down*
in light.

**Type.** A system font stack — SF on Apple, Segoe UI Variable on Windows, Roboto
on Android. It costs zero bytes, never flashes, and is the reason the app feels
native on each platform. Numerals are tabular wherever a value updates, so a
percentage does not jitter as it ticks.

**Motion.** 160ms, one easing curve, and only where it confirms an action.
Disabled by `prefers-reduced-motion` *and* by an in-app toggle.

**Touch.** Every primary control clears 44px. The mobile tab bar and the
floating add button sit in thumb reach; water presets are full-width so 500ml is
about a one-second interaction.

---

## Future work

The foundation is built for these, none are implemented:

- **Web Push** for reminders that fire with the app closed (needs a push server
  and VAPID keys; the `reminders` table is already modelled).
- **Native shim** writing screen-time and sleep rows from HealthKit / Google Fit.
- **A social layer** — friends, shared challenges, accountability partners. The
  schema is per-user with no shared rows, so this would be additive: a
  `friendships` table plus policies that widen `SELECT` on explicitly shared
  data. Nothing needs restructuring.
- **AI weekly summaries** over the same `weeklyReview()` output the review page
  already computes.
- **Import**, to complete the round trip with export.

---

## Licence

Private personal project. No licence granted.
