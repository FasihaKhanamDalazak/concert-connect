# PROMPTS.md — AI Usage, Mistakes and Engineering Corrections

## 1. How AI Was Used in This Project

AI (Claude Code) was used throughout the development of **Concert Connect** (repository: SlotSync)
as a development assistant for system design, code generation, debugging, refactoring and test
preparation:

- Designing the architecture, PostgreSQL schema, locking protocol and milestone plan.
- Generating Next.js API routes, Prisma models and migrations, Zod request schemas and the
  inventory services (holds, expiry, confirmation, cancellation, reconciliation).
- Generating the OpenAPI 3.1 specification from the code and wiring Swagger UI into the app.
- Building the React pages: concert discovery, ticket selection, the 2-minute countdown page,
  My bookings, the organizer dashboard, sign-up and login.
- Writing real-PostgreSQL integration tests, including concurrency tests that fire 100
  simultaneous requests at one event.
- Reviewing concurrency logic, debugging race conditions, deadlocks, runtime errors and layout
  issues across phone, tablet and desktop.
- Building a local, rule-based help chatbot that uses no AI API.

The working rules were set in `CLAUDE.md` before any code: backend first, one approved milestone
at a time, and **every commit made by me, never by the AI**. AI-generated code was treated as a
starting point, not as correct by default. For each guarantee, the protection was removed on
purpose to confirm the test then fails (a _mutation check_), and then restored. Several
AI-written tests turned out to prove nothing; those are listed below.

---

## 2. AI Mistakes, Rejected Approaches & Engineering Corrections

### Issue 1: Concurrency Tests That Passed Without Proving Anything

**Affected feature:** capacity changes racing ticket holds (G1).

**What the AI got wrong:**

- The first race test fired capacity edits against each other. The reserved count never changes
  between two edits, so the test **still passed with the `FOR UPDATE` lock deleted**.
- The second version mixed edits with reservations, but the race window was so small it was never
  hit by chance. It also passed without the lock.
- In the fix itself, the AI forgot that Prisma queries do nothing until awaited, so the queued
  reservation never actually started.

**Why this was a problem:** a green concurrency test that cannot fail gives false confidence in
exactly the part of the system the challenge evaluates.

**What I changed:**

- Replaced the test with a deterministic one: a helper transaction holds the row lock, a
  reservation is confirmed waiting behind it via `pg_stat_activity`, then the capacity edit runs.
- With the lock: 3 of 3 runs pass. Without it: 3 of 3 runs fail, because a held ticket is put back
  on sale.
- Adopted mutation checks for every guarantee. A deliberately naive read-check-write engine gave
  **30 holds for 1 seat** and **199 tickets for 50 seats**, and both race tests caught it.

**Engineering lesson:** a concurrency test is only evidence if it has been seen to fail against a
broken implementation.

### Issue 2: Confirming an Expired Hold Left Its Tickets Stuck Off Sale

**Affected feature:** booking confirmation (G2, G3).

**What the AI got wrong:** the first confirm implementation detected an overdue hold, expired it,
then threw `HOLD_EXPIRED` **inside the same transaction**. The error rolled back the expiry it had
just performed.

**Why this was a problem:** the tickets stayed out of inventory until the next background sweep, so
available seats were lost for a while, in a system whose purpose is not to lose seats.

**What I changed:**

- The transaction now commits the expiry, and the error is raised after the commit.
- The test asserts the tickets are back on sale immediately.
- The same pattern was applied up front to hold cancellation.

**Engineering lesson:** an error raised inside a transaction undoes everything before it,
including the corrections the code meant to keep.

### Issue 3: Two Different Clocks Writing One Inventory Ledger

**Affected feature:** expiry, ledger ordering, every timestamp.

**What the AI got wrong:** the schema used Prisma's `@default(now())` and `@updatedAt`. Prisma
fills those with the **application server's** clock (confirmed in Prisma's runtime source), while
the raw-SQL inventory writes used the **database** clock.

**Why this was a problem:** hold expiry must be judged by one clock. A test caught ledger rows
recorded out of order (`HOLD_CREATED` sorted after `BOOKING_CONFIRMED`).

**What I changed:**

- Moved all 10 timestamp columns to `dbgenerated("now()")`, with an `updated_at` trigger.
- Added a `sequence` column to the ledger, because rows in one transaction share the same `now()`.
- Added a test that fakes the app clock to the year 2000 and proves every stored timestamp still
  comes from PostgreSQL.

**Engineering lesson:** time-based business rules (holds that expire) need exactly one source of
time, and that source should be the database that enforces them.

### Issue 4: Deadlocks Hidden Behind "It Didn't Oversell"

**Affected feature:** the expiry sweeper and hold cancellation (G1, G2).

**What the AI got wrong:** it treated the concert-row lock in the sweeper as optional, because
removing it still never oversold.

**Why this was a problem:** a probe measured the effect. Without the lock, **39 of 60 hold
requests and 7 of 12 sweeps failed with PostgreSQL deadlocks (`40P01`)**. Cancel-vs-confirm
deadlocked the same way, because the two flows took their locks in opposite orders.

**What I changed:** every inventory writer now follows one global lock order: **concert row first,
always**. The order is documented in `ARCHITECTURE.md` and covered by the race tests.

**Engineering lesson:** correctness under concurrency includes liveness. A design that never
oversells but deadlocks under load is still broken.

### Issue 5: A Reconciliation "Safety" Feature That Did Nothing

**Affected feature:** inventory reconciliation (G5).

**What the AI got wrong:** it ran reconciliation in a REPEATABLE READ transaction, with a code
comment claiming this prevented false alarms. A mutation check that removed it changed nothing in
3 runs. Each check is a single SQL statement, already one consistent snapshot, so the claim was
false.

**What I changed:**

- Removed the transaction and corrected the comment.
- Tested the property that actually matters: computing the counts in separate queries raises false
  `AVAILABLE_MISMATCH` alarms under load (3 of 3 runs), so each invariant must be one statement.

**Engineering lesson:** code comments are claims, and claims about concurrency need a test behind
them.

### Issue 6: Database Outages Reported as Server Crashes

**Affected feature:** every database-backed API route.

**What the AI got wrong:**

- The shared route wrapper caught every error, including Next.js's internal signal that marks a
  route as dynamic, and turned it into a 500 (found by `next build`).
- Later, stopping the database during a live check gave `/api/health` 503 but `/api/concerts`
  **500**: `localhost` resolves to two addresses, and the error arrived as an `ECONNREFUSED`
  with no message, which the error handling did not recognise.

**What I changed:**

- The wrapper re-throws framework signals (`unstable_rethrow`).
- Unreachable-database errors, including `P2010 "Server has closed the connection"` (reproduced
  through a TCP proxy), now return `503 SERVICE_UNAVAILABLE` with `Retry-After`.
- A live outage check confirmed 503 on every database route and automatic recovery afterwards.

**Engineering lesson:** a client must be able to tell "try again shortly" from "this is broken";
error classification needs testing against real failures, not assumed error shapes.

### Issue 7: "My Bookings" Did Not List the User's Holds

**Affected feature:** My bookings page and API.

**What the AI got wrong:** the brief requires _"a page listing the signed-in user's own holds and
bookings"_. The AI built the page with bookings only, because no API returned a user's own holds,
and noted holds as out of scope instead of flagging the requirement gap.

**What I changed:**

- Added `GET /api/holds`: the caller's own active holds only, with overdue ones excluded by the
  database clock (expiry on read).
- Documented it in OpenAPI and covered it by the contract test, plus an ownership test (another
  user's holds never appear).
- My bookings now opens with "Waiting for you to confirm", each hold with a live countdown and a
  Confirm button.
- If the holds list fails, bookings still load, with a retry note.

**Engineering lesson:** requirements are checked against the brief's exact wording, not against
what the existing API happens to offer.

### Issue 8: Frontend State Bugs From Next.js 16 Page Caching

**Affected features:** ticket picker, login and registration forms, site header.

**What the AI got wrong:**

- Forms set a "pending" state before navigating and assumed the page would unmount. With Cache
  Components, Next.js keeps visited pages mounted (hidden), so a button still read "Holding…" when
  the user came back. I found this myself in a manual check.
- Forms used fixed element ids. Two cached pages then had the same id in the document at once,
  which an automated browser walkthrough caught.
- The header rendered the signed-in state before React finished hydrating, causing React error
  #418 on **6 of 12** home-page loads.

**What I changed:**

- The frontend was rebuilt with `useId` for every form field.
- A shared `useSessionAfterHydration` hook renders exactly what the server rendered until
  hydration completes: **0 errors in 48 loads**.
- A scripted Edge walkthrough now checks every user flow for page errors.

**Engineering lesson:** framework caching changes component lifecycles; UI state has to be
verified across real navigation, not just a single page load.

### Issue 9: Layouts That Broke at Real Device Widths

**Affected features:** home page sections, header, phone menu.

**What the AI got wrong:**

- Three sections used a 12-column grid with 2rem gaps. Eleven gaps alone (352 px) are wider than a
  360 px phone; one case was hidden because its section clipped overflow.
- The signed-in header ran off the screen on tablets (768 px).
- When switching to the light theme, a `backdrop-filter` on the header made the phone menu position
  itself inside the header, so the menu no longer covered the page.

**What I changed:**

- Small screens now use single-column grids.
- The phone menu now starts below 960 px, and the header blur was removed.
- An automated check now loads 11 pages at 6 widths (360–1440 px), signed in and out, and flags
  anything past the screen edge, including content hidden by clipping.

**Engineering lesson:** responsive layouts are checked by measuring rendered pages at real widths,
not by reading the CSS.

### Issue 10: Help Chatbot Matching the Wrong Answers

**Affected feature:** the local help assistant.

**What the AI got wrong:**

- Typo tolerance allowed two edits on 7-letter words, so "concert" matched "connect" (two letters
  apart). Questions about concerts were answered with "What is Concert Connect?".
- A single question word could satisfy both words of a two-word keyword phrase.

**What I changed:**

- Two-letter typos are only allowed in words of 9+ letters.
- Each word of a phrase must be matched by a different word in the question.
- 37 unit tests cover 23 phrasings, typos ("how do i cancle my bookng"), follow-ups, and 5
  unrelated questions that must get the fallback instead of a guess.
- Features that do not exist (payment, refunds, seat choice, password reset) are answered as
  unavailable rather than invented.

**Engineering lesson:** a support bot that answers confidently and wrongly is worse than one that
says it is not sure.

### Issue 11: Rejected AI Suggestion — Redis for Rate Limiting

**What the AI suggested:** Upstash Redis for rate limiting login and registration.

**Why I rejected it:** I asked "do I really need Redis?". Two low-traffic endpoints do not justify
a second data store, and the brief says to avoid unnecessary technology.

**What I changed:**

- A small PostgreSQL-backed limiter built on an atomic upsert.
- A mutation check proved its concurrency test: a read-then-write limiter admitted 20 of 20
  requests against a limit of 5, and the test failed.

**Engineering lesson:** reaching for infrastructure is a cost; the database already in use is often
enough.

### Issue 12: AI Process Mistakes on the Development Machine

**What the AI got wrong:**

- It assumed port 3000 was this app's dev server. It was another of my projects, and the AI's
  cleanup force-stopped it.
- It reformatted my `CLAUDE.md` with Prettier.
- It cleaned up a live check with `TRUNCATE` on the development database instead of deleting only
  its test rows.

**What I changed:**

- Live checks run on a dedicated, verified-free port (3100/3101) against a separate test database.
- A process is only stopped after its command line is confirmed to be this app's own.
- `CLAUDE.md` is excluded from formatting.

**Engineering lesson:** an AI assistant with shell access needs explicit boundaries, and those
boundaries have to be written down after the first mistake, not the second.

---

## 3. Core Booking-System Engineering & Hard Gates (G1–G5)

### G1 — No Oversell, Ever

- **Enforcement:**
  - Every hold runs in one transaction that locks the concert row (`SELECT … FOR UPDATE`).
  - Seats are taken only by a conditional `UPDATE … SET "availableTickets" = "availableTickets" - n
WHERE "availableTickets" >= n`; the affected-row count decides success.
  - A `CHECK (availableTickets >= 0 AND availableTickets <= capacity)` constraint is the final
    database backstop.
- **Results:** 100 simultaneous users for the last seat → exactly 1 succeeds, 99 fail cleanly. A
  live run of 50 parallel HTTP requests gave 1 × 201 and 49 × 409.

### G2 — Holds Release Themselves

- Holds expire after **2 minutes**, timed by the database clock.
- Overdue holds stop counting immediately, on every read and before every allocation (expiry on
  read), and a `CRON_SECRET`-protected sweeper releases them in bulk.
- Expiry is idempotent: 8 sweepers running at once release each hold exactly once.

### G3 — Confirm Is Idempotent

- Confirmation requires an `Idempotency-Key`.
- A unique index on `(userId, idempotencyKey)`, a stored request hash and the stored booking are
  written in the same transaction as the booking.
- A retry returns the original booking (`200`, `Idempotent-Replayed: true`). The same key on
  different data returns `409`.
- 20 simultaneous retries with one key create **one** booking, and every caller receives it.

### G4 — Owners Only

- The user's identity comes only from the server session; a `userId` in the request body is
  ignored.
- Confirming, cancelling or reading someone else's hold or booking returns `404` and writes
  nothing.
- Organizers can only edit their own concerts, and the role is re-read from the database instead
  of trusted from the token.

### G5 — The Books Reconcile

A reconciliation service checks two independent equations for every concert:

- `available = capacity − active_holds − confirmed_bookings`
- `available = capacity + Σ inventory ledger`

The ledger is append-only (a database trigger blocks updates and deletes). The service also flags
any hold or booking whose ledger entries contradict its status. It reports problems and never
silently repairs them. It stays clean while 60 mixed operations run concurrently.

---

## 4. Database & Concurrency Notes

- **PostgreSQL** throughout: Docker locally, Neon in production. Inventory-changing transactions
  run at READ COMMITTED; correctness comes from the row lock plus the conditional update, not from
  the isolation level.
- **One lock order** for every inventory writer (concert row first) prevents the deadlocks found in
  Issue 4.
- **Every timestamp from the database clock** (Issue 3), so expiry never depends on the app
  server's time.
- **Known environment issue:** some local concurrency runs failed with `timeout exceeded when trying
to connect`. A plain `pg` probe with no app code reproduced it (1 of 240 connections hung), and
  PostgreSQL logged nothing, which points to Docker Desktop networking on a low-memory laptop.
  The root cause is not proven. It never produced a wrong result: when it struck, every
  correctness assertion still held. Laptop sleep (Modern Standby) also paused some runs, confirmed
  in the Windows power log.

---

## 5. Verification Coverage

**259 automated tests** (unit plus real-PostgreSQL integration), and a scripted browser walkthrough.

| Category                | What is verified                                                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication & roles  | Registration, login, rate limiting under concurrency, secure cookies, fan vs organizer boundaries, role re-read from the database                           |
| Event management        | Organizer creates concerts with a fixed capacity, drafts hidden from fans, capacity cannot drop below reserved tickets, concert cancellation releases holds |
| Availability            | Live availability, overdue holds counted as free, city search, upcoming-only listing                                                                        |
| Holds & TTL (G2)        | 2-minute expiry by the database clock, expiry on read, concurrent sweepers, sweepers racing new holds, confirm vs expiry                                    |
| Idempotent confirm (G3) | Replays return the same booking, 20 simultaneous retries → one booking, key reuse on another hold → 409                                                     |
| Concurrency (G1)        | 100 users for 1 seat → exactly 1 success; 100 users for 50 seats → no oversell; cancels racing holds on a sold-out concert                                  |
| Ownership (G4)          | Other users' holds and bookings refused on confirm, cancel, read and list                                                                                   |
| Reconciliation (G5)     | Both equations after every operation type, under 60 concurrent operations, and tampered rows reported by name                                               |
| API documentation       | The OpenAPI spec must match the implemented routes exactly; every example and real response is validated against its schema                                 |
| Frontend                | Organizer and fan flows end to end in Edge, 0 hydration errors, 11 pages × 6 screen widths, chatbot on desktop and phone                                    |

---

## 6. Final Development Reflection

AI made it possible to build a complete system quickly: a transactional booking engine, a
self-checking API specification, and a full frontend. But the most valuable work was proving the
AI's output wrong. Testing and mutation checks uncovered:

- concurrency tests that could not fail
- a confirmation that stranded tickets
- two clocks writing one ledger
- deadlocks hidden behind "it never oversold"
- a false claim in a code comment
- outages reported as crashes
- a missed requirement
- UI bugs that only appear with real navigation and real screen sizes

Each one was caught by a check designed to fail, and each fix kept a test that proves it. The
result is a system whose five guarantees are enforced by PostgreSQL itself and demonstrated, not
assumed. The AI's mistakes are recorded here rather than hidden.
