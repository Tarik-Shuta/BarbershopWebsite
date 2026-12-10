# Urban Barbershop API

The API uses Node.js 24, Express 5, TypeScript, PostgreSQL, Prisma, and Zod.

## Setup

1. Keep the existing `backend/.env` file and confirm that `DATABASE_URL` is a valid PostgreSQL connection string. `FRONTEND_URL` must include `http://localhost:5173` for local development and the exact deployed frontend origin for production; separate multiple origins with commas.
2. From this directory, install dependencies with `npm install`.
3. Generate the Prisma client and apply committed migrations with `npm run db:generate` and `npm run db:deploy`.
4. Copy `.env.example` to `.env`, set `SEED_PASSWORD` to a password of at least 8 characters, then run `npm run db:seed` to create the development barber and demo customer accounts. The script refuses to run in production.
5. Start the development server with `npm run dev`. From `frontend`, run `npm run dev` in a second terminal. Copy `frontend/.env.example` to `.env.local` and leave `VITE_API_URL` empty: the Vite dev server proxies `/api` to `http://localhost:3000`.

The seed creates barber accounts for Harun, Kenan, and Ajdin, plus `customer@urban-barbershop.local`. The shared seed password is the value of `SEED_PASSWORD`; barber emails use `<name>@urban-barbershop.local`.

Set `DEMO_MODE=true` to offer one-click demo accounts on the login page (`POST /api/auth/demo` with `{ "role": "customer" | "barber" }`). The demo barber is `DEMO_BARBER` (default `Harun`), and that barber's schedule is regenerated on a demo login after a restart, after 20 minutes without any demo-account request, or once the data is 3 hours old: walk-ins, demo-account bookings, time off and weekly hours are replaced, while bookings of real registered customers are kept. Only enable it on the showcase deployment. See `src/lib/demo.ts`.

The health check is `GET /health`. It reports whether both the API and its database are reachable. Create a booking with `POST /api/bookings` using JSON fields `barber`, `service`, and an ISO 8601 future `startsAt`; `notes` is optional. The customer name and phone come from the signed-in account. Invalid payloads receive a `400` response.

For production, build with `npm run build`, apply committed migrations with `npm run db:deploy`, then run `npm start`.

`npm start` sets `NODE_ENV=production` before loading the app, so the backend refuses to start without `AUTH_SECRET`. Use a randomly generated secret of at least 32 bytes (for example, `openssl rand -base64 48`).

Login attempts are limited per client IP in the backend process. If the service is scaled to multiple instances, move this limit to shared storage so it applies across all instances.

For hosting, add `DATABASE_URL`, `AUTH_SECRET`, and `FRONTEND_URL` in the backend service's environment settings. Set `FRONTEND_URL` to every deployed frontend origin (scheme and hostname, without a path), separated by commas. Leave the frontend build's `VITE_API_URL` empty and add a rewrite on the frontend static site from `/api/*` to `https://<backend-host>/api/*`, placed before the SPA `/*` → `/index.html` rule. The API must be same-origin with the frontend so the auth cookie is first-party (Safari blocks third-party cookies). Set `VITE_MAPBOX_ACCESS_TOKEN` to a public Mapbox token. Vite embeds `VITE_*` values at build time, so set them before building or redeploying the frontend. The Mapbox token must allow the deployed frontend URL in its URL restrictions. After deploy, check `https://<backend-host>/health`; `database: "connected"` means the API and database are ready.
