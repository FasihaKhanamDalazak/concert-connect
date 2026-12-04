# SlotSync

> The right ticket. The right time. Every time.

A concert ticket reservation backend that hands out a fixed number of tickets correctly, even when
thousands of users try to reserve the last ones at once. Correctness is enforced by PostgreSQL
transactions and row locks, not by application-level checks.

**Status:** backend-first, built in small milestones. See [MILESTONES.md](MILESTONES.md) for
progress.

## Features (planned)

- Register and log in; users and organizers.
- Browse concerts and view ticket availability.
- Hold 1–N tickets temporarily, with server-side expiry.
- Confirm holds into bookings, idempotently.
- Cancel holds and bookings.
- Organizers create and manage their own concerts.
- Inventory reconciliation to detect any discrepancy.
- Interactive API docs (OpenAPI 3.1 + Swagger UI) at `/api/docs`.

## Stack

Next.js (App Router) · TypeScript (strict) · PostgreSQL (Neon) · Prisma + raw SQL for locking ·
Auth.js · Zod · Vitest · Playwright · Vercel.

## Setup

```bash
npm install
npm run db:up          # start local PostgreSQL (Docker)
cp .env.example .env   # then fill in the values
npm run dev
```

The local database runs in Docker (`docker-compose.yml`): `slotsync` for development and
`slotsync_test` for integration tests.

To see the UI with some content, add demo concerts through the API while `npm run dev` is
running (local only; it refuses any other host and does nothing if it already ran):

```bash
npm run db:seed-demo                       # or: node scripts/seed-demo.mjs http://localhost:3001
```

It creates `organizer@demo.local` and `fan@demo.local` (password `demo-password-123`) and five
concerts, one nearly sold out and one sold out.

## Database migrations

```bash
npx prisma migrate deploy   # apply all migrations to DATABASE_URL
npx prisma migrate status   # check which migrations are applied
```

Migrations live in `prisma/migrations/`. Rules Prisma cannot express (check constraints, partial
indexes, triggers) are hand-written at the end of each migration; see
[ARCHITECTURE.md](ARCHITECTURE.md).

## Testing

```bash
npm run db:up   # the test database lives in the same container
npm test        # migrate slotsync_test, then run all tests
```

Tests run against a real PostgreSQL database, `slotsync_test`, never against mocks. Before the run,
all migrations are applied to it; before each test, every table is truncated. As a safety guard,
the suite refuses to start unless the database name ends in `_test`. Override the target with
`TEST_DATABASE_URL`.

- `tests/unit/` — pure logic (environment validation, error/response helpers).
- `tests/integration/` — behaviour that depends on PostgreSQL (constraints, and later the
  inventory engine and its concurrency tests).

## Environment variables

| Variable                | Required   | Description                                                                                                                        |
| ----------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | yes        | PostgreSQL connection string (pooled on Neon)                                                                                      |
| `DIRECT_URL`            | no         | Direct (non-pooled) URL for migrations                                                                                             |
| `AUTH_SECRET`           | yes        | Session signing secret, at least 32 characters                                                                                     |
| `HOLD_DURATION_MINUTES` | no         | How long a hold lasts. Default `10`                                                                                                |
| `MAX_TICKETS_PER_HOLD`  | no         | Max tickets in one hold. Default `6`                                                                                               |
| `CRON_SECRET`           | production | Bearer secret for `/api/internal/*` (sweeper, reconcile; min 16 chars). Unset = both disabled; required when `NODE_ENV=production` |
| `DATABASE_POOL_MAX`     | no         | Max DB connections per app instance. Default `10`                                                                                  |

Variables are validated at first use by `src/server/env.ts` (not at build time, so `next build`
needs no secrets). In production a missing `CRON_SECRET` is an error.

## Scripts

| Command                | Purpose                    |
| ---------------------- | -------------------------- |
| `npm run dev`          | Start the dev server       |
| `npm run build`        | Production build           |
| `npm run lint`         | ESLint                     |
| `npm run typecheck`    | TypeScript check           |
| `npm run format:check` | Verify Prettier formatting |
| `npm test`             | Run all tests once         |
| `npm run test:watch`   | Run tests in watch mode    |

## API

Interactive docs: run the app and open **`/api/docs`** (Swagger UI); the raw spec is
`/api/openapi.json` (OpenAPI 3.1).

To try protected endpoints from Swagger UI:

1. `POST /api/auth/register` (add `"role": "ORGANIZER"` to manage concerts).
2. `GET /api/auth/csrf` and copy the `csrfToken`.
3. `POST /api/auth/callback/credentials` with that token, your email and password and header `X-Auth-Return-Redirect` set to `1`. The browser stores the httpOnly session cookie and
   sends it on every later call from the page. A failed login is also `200`, with
   `error=CredentialsSignin` in the returned `url`.
4. `GET /api/me` confirms who you are.

For `POST /api/holds/{id}/confirm`, put any new UUID in the `Idempotency-Key` header; sending
the same key again returns the same booking (`200`, `Idempotent-Replayed: true`).

Endpoints:

| Method    | Path                                                   | Access                                |
| --------- | ------------------------------------------------------ | ------------------------------------- |
| POST      | `/api/auth/register`                                   | public                                |
| —         | `/api/auth/*` (Auth.js login, CSRF, session, sign-out) | public                                |
| GET       | `/api/me`                                              | logged in                             |
| GET       | `/api/concerts`                                        | public                                |
| POST      | `/api/concerts`                                        | organizer                             |
| GET       | `/api/concerts/{id}`                                   | public                                |
| PATCH     | `/api/concerts/{id}`                                   | owning organizer                      |
| GET       | `/api/concerts/{id}/availability`                      | public                                |
| GET       | `/api/organizer/concerts`                              | organizer (own concerts only)         |
| POST      | `/api/concerts/{id}/holds`                             | logged in                             |
| GET       | `/api/concerts/{id}/holds`                             | owning organizer                      |
| GET       | `/api/concerts/{id}/bookings`                          | owning organizer                      |
| GET       | `/api/concerts/{id}/reconciliation`                    | owning organizer                      |
| GET       | `/api/holds/{id}`                                      | hold owner                            |
| POST      | `/api/holds/{id}/confirm` (header `Idempotency-Key`)   | hold owner                            |
| POST      | `/api/holds/{id}/cancel`                               | hold owner                            |
| GET       | `/api/bookings`                                        | logged in (own bookings)              |
| GET       | `/api/bookings/{id}`                                   | booking owner                         |
| POST      | `/api/bookings/{id}/cancel`                            | booking owner                         |
| GET, POST | `/api/internal/expire-holds`                           | `Authorization: Bearer <CRON_SECRET>` |
| GET       | `/api/internal/reconcile`                              | `Authorization: Bearer <CRON_SECRET>` |
| GET       | `/api/docs`, `/api/openapi.json`                       | public                                |

Errors always have the shape `{ "error": { "code", "message", "details?" } }`.

## Deployment (Vercel + Neon)

Not deployed yet (planned milestone). What the code is prepared for:

- **Database URLs.** `DATABASE_URL` = Neon's **pooled** connection string (PgBouncer, transaction
  mode) for the app; `DIRECT_URL` = the **direct** string, used only by `prisma migrate deploy`.
  The app's locking runs inside explicit transactions and uses only unnamed prepared statements
  (checked in `@prisma/adapter-pg`), which is what transaction pooling supports.
- **Migrations:** run `npx prisma migrate deploy` against `DIRECT_URL` before or during deploy.
- **Sweeper:** `vercel.json` schedules `GET /api/internal/expire-holds` daily (03:00 UTC), the
  most frequent schedule Vercel's Hobby plan allows. Ticket counts do not depend on it: every
  inventory operation expires overdue holds first (lazy expiry); the sweeper only tidies up. On a
  paid plan it can run every minute. Vercel is expected to send `CRON_SECRET` as a bearer token;
  to be verified at deployment.
- **Health:** `GET /api/health` returns `200` when the app can query the database within 3 s,
  `503` otherwise.
- **Outages:** an unreachable or overloaded database gives `503 SERVICE_UNAVAILABLE` with
  `Retry-After: 5`, never a `500`.
- **Headers:** `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`,
  HSTS on every route; a strict Content-Security-Policy on `/api/docs` (same-origin only).

## Frontend

Pages live in `src/app/(web)`, shared UI in `src/components`, the API client in `src/lib`. The
frontend uses only the HTTP API; see ARCHITECTURE.md, "Frontend".

Organizers manage their concerts at `/organizer` ("Dashboard" in the header when logged in as
`organizer@demo.local`).

## Docs

- [MILESTONES.md](MILESTONES.md) — milestone and commit checklist.
- [ARCHITECTURE.md](ARCHITECTURE.md) — system design, data model, inventory and locking.

Sections on migrations, testing, API documentation and deployment are filled in as those
milestones land.
