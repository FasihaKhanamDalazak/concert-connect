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
`slotsync_test` for integration tests. Migrations and tests are added in later milestones.

## Environment variables

| Variable                | Required | Description                                       |
| ----------------------- | -------- | ------------------------------------------------- |
| `DATABASE_URL`          | yes      | PostgreSQL connection string (pooled on Neon)     |
| `DIRECT_URL`            | no       | Direct (non-pooled) URL for migrations            |
| `AUTH_SECRET`           | yes      | Session signing secret, at least 32 characters    |
| `HOLD_DURATION_MINUTES` | no       | How long a hold lasts. Default `10`               |
| `MAX_TICKETS_PER_HOLD`  | no       | Max tickets in one hold. Default `6`              |
| `CRON_SECRET`           | no       | Shared secret for the internal expiration sweeper |

Variables are validated at first use by `src/server/env.ts`.

## Scripts

| Command                | Purpose                    |
| ---------------------- | -------------------------- |
| `npm run dev`          | Start the dev server       |
| `npm run build`        | Production build           |
| `npm run lint`         | ESLint                     |
| `npm run typecheck`    | TypeScript check           |
| `npm run format:check` | Verify Prettier formatting |

## Docs

- [MILESTONES.md](MILESTONES.md) — milestone and commit checklist.
- [ARCHITECTURE.md](ARCHITECTURE.md) — system design, data model, inventory and locking.

Sections on migrations, testing, API documentation and deployment are filled in as those
milestones land.
