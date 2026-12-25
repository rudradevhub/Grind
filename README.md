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

Use with no account · data stored on the device · backup file with optional
password encryption, and restore · daily copies on
the device · a self-updating backup file in desktop Chrome and Edge · optional cloud backup and cross-device sync ·
onboarding · habits (all kinds and schedules) with reminder times · rest days ·
vacation mode · pause/archive · water tracker · tasks with categories, subtasks
and recurrence · goals · journal and gratitude · focus timer · reading tracker ·
calendar · insights · weekly review · streaks · daily score · light/dark/system
themes · search and quick add · CSV export · account deletion · installable PWA
that opens offline · row-level security.

### Partially implemented

**Reminders.** A habit's reminder is sent while the app is open or still alive in
the background. A phone that has closed the app will not be woken.

**Offline.** Everything works offline after the first visit, which needs the
network once to download the app.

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

### The device is the source of truth

All data lives in IndexedDB on the user's device, as one record holding the data,
the upload queue and any refused writes, saved together so they cannot disagree.
The app never waits for a server: no account is needed, every screen is a static
page, and the service worker caches all of them.

```
Browser
├─ service worker ─────────── serves the app with no network
├─ DataProvider ───────────── owns the data; every change is applied locally first
│  ├─ IndexedDB ───────────── the primary copy (localStorage if unavailable)
│  ├─ upload queue ────────── only used once a cloud account is linked
│  └─ Supabase (optional) ─── second copy, realtime sync between devices
└─ lib/domain/* ───────────── pure functions: dates, habits, streaks, score,
                              analytics, backup. No React, no network.
```

### Rules the sync layer follows

- Nothing is uploaded without a live session.
- A write the database refuses is kept and shown in Settings, never discarded.
- Downloads are merged with unsent local changes, so none disappear.
- Linking a device that already has data to an account merges the two. Signing
  into a *different* account asks first.
- Primary keys are generated on the client and every write is an upsert, so a
  queued write can safely be sent twice.

### Cloud access

The browser talks to Postgres directly and **Row Level Security is the
authorization layer**. `supabase/migrations/0002_rls.sql` is the security
boundary; `tests/rls/isolation.test.ts` checks it with two real accounts.

### Derived data is computed, not stored

Scores, streaks and analytics are computed from raw rows at read time, so they
cannot drift out of step with the data.

---

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router) | Static pages, Vercel deploy |
| Language | TypeScript, `strict` + `noUncheckedIndexedAccess` | |
| UI | React 19, Tailwind CSS v4 | |
| Cloud (optional) | Supabase — Postgres, Auth, Realtime, RLS | One service for the three things this needs |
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

The app runs without any of this. Set up Supabase only if you want cloud backup
and sync between devices. It is free and takes about five minutes.

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) and sign in.
2. **New project.** Pick a name, a strong database password (save it), and the
   region closest to you.
3. Wait for provisioning to finish.

### 2. Run the migrations

In the Supabase dashboard, open **SQL Editor → New query**, then run these three
files **in order**, pasting the whole contents of each:

1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_rls.sql`
3. `supabase/migrations/0003_grants_and_goal_links.sql` (also run this on a
   project that already has the first two)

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

Open <http://localhost:3000> and walk through onboarding. If Settings says no
cloud server is set up although you added the keys, restart the dev server:
they are read at build time.

A free Supabase project pauses after a period without use. Cloud backup stops
until you restore it in the dashboard; the app keeps working from the device.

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

**156 unit tests**, run in a few seconds, cover the domain logic (dates, habits,
streaks, score, tasks, quick entry, CSV export) and the local-first layer
(upload queue, merging, device storage, backup encryption, reminders).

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

Send them the URL. Their data stays on their own device, and they need no
account. If they create one for cloud backup, RLS keeps accounts separate; run
the isolation suite against your real project once before sharing.

---

## Security checklist

| Item | Status |
|---|---|
| Data at rest | On the user's device, in the browser's storage for this site. Protected by the device lock; not separately encrypted |
| Backup files | Optional AES-256-GCM, key from PBKDF2-SHA-256 (600,000 iterations) |
| Network | Content Security Policy limits connections to this site and Supabase |
| Authentication | Supabase Auth, email + password, PKCE flow (cloud backup only) |
| Session storage | Cookies readable by the page, as the browser client requires |
| Authorization | Postgres RLS on all 14 tables, `enable` + **`force`** |
| Anonymous access | Revoked on all tables and functions |
| Input validation | Zod on auth forms; `CHECK` constraints on every table; restored files are sanitised |
| XSS | No `dangerouslySetInnerHTML` outside the theme bootstrap script |
| Open redirect | `next` parameters are rejected unless relative |
| Formula injection | CSV export escapes leading `= + - @` |
| Secrets | Only the anon key reaches the browser; service-role key is test-only and gitignored |
| Service worker | Never caches Supabase responses or `/auth/*` |
| Shared devices | Signing out keeps the data on the device. Use **Settings → Erase this device** |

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
│  ├─ (app)/              the screens, all static
│  ├─ (auth)/             cloud sign in, register, forgot, reset
│  ├─ auth/               email-link callback; cookie repair for older sessions
│  ├─ onboarding/         3-screen wizard, its own shell
│  └─ globals.css         design tokens, base styles, utilities
├─ components/            ui, layout, settings, today, system, feature folders
└─ lib/
   ├─ domain/             pure logic: no React, no network
   ├─ store/              DataProvider, actions, device storage, sync, queue
   ├─ supabase/           browser client
   └─ auth/               form validation and error copy
supabase/migrations/      0001 schema, 0002 RLS, 0003 grants
tests/                    unit tests + RLS isolation suite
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
- **Automatic backup on phones**, which browsers do not reliably allow. It needs
  a native wrapper.
- **App lock** (PIN or biometrics) with encryption of the on-device data.

---

## Licence

Private personal project. No licence granted.
