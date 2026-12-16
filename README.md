# Urban Barbershop

A full-stack booking app for a barbershop. Customers book a barber and a service in 30-minute slots. Barbers run their day from a dashboard: they accept or decline requests, add walk-ins, block time off and set their weekly hours.

**Live demo: [urban-barbershop.onrender.com](https://urban-barbershop.onrender.com)**

> On the login page, click **Demo klijent** or **Demo barber** to sign in without registering. The demo is filled with two weeks of history, a week of appointments and open requests, and it starts fresh for each new visitor.
> It runs on free hosting, so the first request after a quiet period can take up to a minute while the server wakes up. The site shows a notice while it waits.

The interface is in Bosnian, because the app is built for a shop in Bosnia and Herzegovina.

## Features

**Customers**
- Register and log in (HttpOnly cookie session)
- Pick a barber, service, day and a free slot, with taken, off-duty and closed slots greyed out
- Track their requests: pending, confirmed, declined, cancelled or expired
- Cancel up to 2 hours before the appointment and see the barber's reason when the barber cancels

**Barbers**
- **Day book**: a timeline of the day's confirmed appointments, time off and hours they don't work
- Accept or decline requests; new requests get a "Novo" tag, a toast and a count in the tab title
- Add walk-in and phone bookings, which are confirmed right away
- Cancel appointments with a reason the customer sees
- Block days off, holidays and breaks, and set regular weekly hours
- See customer cancellations they haven't acknowledged yet
- The dashboard refreshes every 60 seconds, in a background tab too, so the tab title can announce new requests

**Shop rules (enforced by the server)**
- Slots every 30 minutes, 10:00–19:30, in the shop's time zone (`Europe/Sarajevo`), whatever the visitor's own time zone
- Customers can book up to 30 days ahead and hold at most 3 active bookings
- The shop is closed on Sundays
- Requests nobody answered before their start time expire automatically

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, React Router 7, React Compiler, Motion, Mapbox GL |
| Backend | Node.js 24, Express 5, TypeScript (ESM), Zod |
| Database | PostgreSQL, Prisma 6 |
| Testing | `node:test` (backend), Vitest + React Testing Library (frontend), Playwright (end-to-end) |
| Hosting | Render (static site + web service), Supabase (PostgreSQL) |

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>React SPA"]
    subgraph Render
        S["Static site<br/>urban-barbershop.onrender.com"]
        A["Express API<br/>web service"]
    end
    D[("Supabase<br/>PostgreSQL")]

    B -- "pages and assets" --> S
    B -- "/api/* (same origin)" --> S
    S -- "rewrite /api/*" --> A
    A -- "Prisma" --> D
```

The browser only ever talks to the frontend's own origin. The static host rewrites `/api/*` to the backend, and Vite's dev server does the same locally. That keeps the auth cookie first-party, which Safari and Firefox require.

```text
BarbershopWebsite/
├── backend/
│   ├── prisma/          # schema, migrations, local seed script
│   └── src/
│       ├── lib/         # auth, locks, slot rules, working hours, demo data
│       └── routes/      # auth, bookings, time off, working hours
└── frontend/
    └── src/
        ├── pages/       # Home, Book, Account, Profile, BarberDashboard
        ├── components/  # site sections and dashboard/ (day book, requests, …)
        └── lib/         # session store, shop-time date helpers
```

## Engineering highlights

### No double bookings, even under concurrent requests
Checking "is this slot free?" and then inserting is a race: two customers can pass the check at the same moment. So every booking insert runs in a transaction that first takes a **Postgres advisory lock** on `[barber, startsAt]`. The second request waits, then sees the first booking and gets a `409`. A **partial unique index** on active bookings (`PENDING`/`CONFIRMED` only, so cancelled slots can be rebooked) backs this up at the database level. Prisma can't model partial indexes, so it lives in a raw-SQL migration.

### A consistent lock order
Other rules need locks too: the 3-active-bookings limit (per-user lock), and time off or weekly hours that must not change while a booking is being checked against them (per-barber schedule lock, **shared** by booking inserts and **exclusive** for schedule changes). Every code path takes locks in the same order, `user → schedule → slot`, so transactions can't deadlock. See [`backend/src/lib/locks.ts`](backend/src/lib/locks.ts).

### Hand-rolled, hardened auth
- Tokens are signed with HMAC-SHA256 (`payload.signature`) and checked with a constant-time comparison. Passwords are hashed with **scrypt**.
- The token is sent as an **HttpOnly, SameSite=Lax** cookie scoped to `/api`, plus `Secure` behind HTTPS (`trust proxy` is configured for the host's proxy).
- **CSRF guard**: cookie-authenticated writes must come from an `Origin` on the allowlist.
- Security headers via **helmet** (strict CSP, `nosniff`, frame protection, HSTS).
- In-memory **rate limiting** on login and registration, per IP and per email.
- In production the server refuses to start without a ≥32-byte secret.

### Time zones handled on purpose
All shop rules (opening hours, closed days, "today", the booking horizon) are computed in `Europe/Sarajevo`, on both the server and the client, never in the browser's own zone. A visitor abroad sees the same slots as a local one, and daylight-saving changes don't shift appointments. These rules are unit tested, DST transitions included.

### The server owns the rules
Services, the booking horizon, the active-booking limit, the cancellation cutoff and closed days are defined once on the backend and served to the frontend (`/api/services`, `/api/booking-rules`). The UI keeps fallbacks for when they haven't loaded yet, and its own copy of the 10:00–19:30 slot grid; the server checks every rule either way.

### Lazy state transitions instead of cron jobs
Unanswered requests become `EXPIRED` the next time anyone reads them, with one indexed `UPDATE`. Cancellations and decisions are single conditional updates (`WHERE status IN (…) AND startsAt >= …`), so a customer cancelling and a barber deciding at the same moment can't overwrite each other.

### A demo that stays fresh
With `DEMO_MODE=true`, the login page offers one-click demo accounts that all visitors share. A demo login regenerates the demo barber's schedule around the current date (history, upcoming appointments, open requests, an unseen cancellation and a time-off block) when the previous visitor has left: after a cold start, after 20 minutes without demo activity, or once the data is 3 hours old. While someone is still using the demo, switching between the customer and barber accounts keeps their changes. Real customers' bookings are left untouched. The generator is a pure, seeded function with its own tests ([`backend/src/lib/demo.ts`](backend/src/lib/demo.ts)).

### Built for a host that sleeps
The free backend cold-starts. The frontend pings `/api/health` first, shows a wake-up notice if the answer is slow, and holds API calls until the server responds instead of failing.

## Running locally

**Prerequisites:** Node.js 24 and a PostgreSQL database (local, or a free Supabase project).

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env      # then fill in the values below
npm run db:generate
npm run db:deploy         # apply migrations
npm run db:seed           # barbers Harun, Kenan, Ajdin + a test customer (local DB only)
npm run dev               # http://localhost:3000
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `AUTH_SECRET` | Token signing secret; generate one with `openssl rand -base64 48` |
| `FRONTEND_URL` | Comma-separated allowed origins (CORS and CSRF), e.g. `http://localhost:5173` |
| `PORT` | API port, default `3000` |
| `TRUST_PROXY_HOPS` | Reverse proxies in front of the API, `1` on Render |
| `SEED_PASSWORD` | Password for the seeded accounts (≥ 8 characters) |
| `DEMO_MODE` | `true` enables the one-click demo accounts. **It regenerates the demo barber's schedule, so never enable it for a real shop.** |
| `DEMO_BARBER` | Barber the demo barber login uses, default `Harun` |

The seed script creates `harun@`, `kenan@` and `ajdin@urban-barbershop.local` (barbers) and `customer@urban-barbershop.local`, all with `SEED_PASSWORD`.

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local   # then set VITE_MAPBOX_ACCESS_TOKEN
npm run dev                  # http://localhost:5173
```

Leave `VITE_API_URL` empty: the Vite dev server proxies `/api` to `http://localhost:3000`. Set `API_PROXY_TARGET` to proxy to another backend.

### Tests and checks

```bash
cd backend  && npm test                    # slots, working hours, demo data, validation
cd frontend && npm test && npm run lint    # Vitest: booking page, barber dashboard, date and phone helpers
```

The frontend's component tests (Vitest and React Testing Library) render the booking page and the barber dashboard against a mocked API, with the clock fixed and the browser set to New York time. They cover slot availability, time off, closed Sundays, a slot taken in the meantime, accepting and declining requests, new-request alerts and cancellations.

The end-to-end tests (Playwright) run the real backend and frontend against a throwaway Postgres database and follow one appointment through the app: a visitor registers and requests a slot, another customer sees it taken, the barber accepts it, then cancels it with a reason the customer reads on their profile.

```bash
cd frontend
npm run e2e:db                  # local Postgres on port 54329 (Podman; Docker works with the same arguments)
npx playwright install chromium # once
npm run e2e                     # migrates, empties and seeds the e2e database, then starts both servers
```

The e2e setup never reads the database from `backend/.env`: it uses `E2E_DATABASE_URL` (default `postgresql://postgres:postgres@localhost:54329/urban_e2e`) and refuses any database that isn't local and named `*_e2e`.

GitHub Actions runs all of this on every push ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

## Deployment

- **Database:** create a Supabase project and run `npm run db:deploy` against it.
- **Backend (Render web service):** root `backend`, build `npm install && npm run db:generate && npm run build`, start `npm start`. Set `DATABASE_URL`, `AUTH_SECRET`, `FRONTEND_URL` (the frontend's exact origin), and `DEMO_MODE=true` for the public demo. `GET /health` reports whether the database is reachable.
- **Frontend (Render static site):** root `frontend`, build `npm install && npm run build`, publish `dist`. Add a rewrite from `/api/*` to `https://<backend>/api/*` **before** the SPA fallback `/*` → `/index.html`. Set `VITE_MAPBOX_ACCESS_TOKEN` before building, because `VITE_*` values are embedded at build time.

## What I learned

Building this taught me that the hard part of a booking system is correctness under concurrency, not the forms: race conditions, lock ordering, and making the database enforce invariants instead of trusting application checks. I also learned how cookies, CORS and CSRF interact once the frontend and backend are on different hosts, how to treat time zones and daylight-saving time explicitly, and how to deploy and debug a full-stack app on free infrastructure.
