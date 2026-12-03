# Milestones

One milestone = one reviewed commit, and each commit is a complete, meaningful unit of work (a feature together with its tests), not an artificial slice. "Committed" is ticked by the project owner after they commit
it personally.

Legend: ✅ done · ⏳ pending

| #   | Commit (suggested message)                                          | Tests / checks                                                                                                                                                                                 | Committed |
| --- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 1   | chore: initialize Next.js app with strict TypeScript                | build, lint, typecheck                                                                                                                                                                         | ✅        |
| 2   | chore: add Prettier and lint/format scripts                         | lint, typecheck, format:check                                                                                                                                                                  | ✅        |
| 3   | chore: add Zod-validated environment configuration                  | lint, typecheck, manual valid/invalid run                                                                                                                                                      | ✅        |
| 4   | feat: add typed application errors and route helpers                | lint, typecheck, manual status-code run                                                                                                                                                        | ✅        |
| 5   | docs: add README and MILESTONES                                     | format:check                                                                                                                                                                                   | ✅        |
| 6   | feat: configure PostgreSQL and Prisma                               | generate, DB connection via app client                                                                                                                                                         | ✅        |
| 7   | feat: add Prisma schema, client and User model                      | migration applied, 5 constraint checks in psql                                                                                                                                                 | ✅        |
| 8   | feat: add Concert model with inventory check constraints            | migration applied, 8 constraint checks in psql                                                                                                                                                 | ✅        |
| 9   | feat: add Hold model with partial expiry index                      | migration applied, no drift, 7 checks in psql                                                                                                                                                  | ✅        |
| 10  | feat: add Booking model with one-booking-per-hold constraint        | migration applied, no drift, 6 checks in psql                                                                                                                                                  | ✅        |
| 11  | feat: complete schema with idempotency records and inventory ledger | migration applied, no drift, 10 checks + ledger scenario in psql                                                                                                                               | ✅        |
| 12  | test: add Vitest integration harness on real PostgreSQL             | 17 tests pass (npm test); _test guard verified                                                                                                                                                 | ✅        |
| 13  | feat: user registration with password hashing and rate limiting     | 30 tests pass; limiter mutation check fails as expected                                                                                                                                        | ✅        |
| 14  | feat: Auth.js login, sessions and role guards                       | 45 tests pass (twice); live login/CSRF/cookie check                                                                                                                                            | ✅        |
| 15  | feat: concert management APIs                                       | 68 tests pass; lock mutation check fails as expected; live check                                                                                                                               | ✅        |
| 16  | feat: transactional ticket holds with row-level locking             | 80 tests pass (twice); naive-engine mutation oversells 30x and is caught; live 50-request HTTP race: 1 × 201                                                                                   | ✅        |
| 17  | feat: hold expiration with lazy expiry and a sweeper                | 90 tests pass (full suite twice, clean); naive-expiry and unlocked-sweeper mutations caught; live sweeper over HTTP                                                                            | ✅        |
| 18  | feat: idempotent booking confirmation                               | 105 tests pass; confirm-vs-expiry race splits both ways and never both; 3 mutations caught                                                                                                     | ✅        |
| 19  | feat: hold and booking cancellation                                 | 124 tests pass (full suite twice); cancel races release exactly once; 3 mutations caught (one deadlocks); live HTTP check                                                                      | ✅        |
| 20  | feat: inventory reconciliation and organizer views                  | 141 tests pass (full suite twice in a row); 6 tamper cases detected; no false alarm under 30 concurrent reconciles; naive-count mutation caught 3/3                                            | ✅        |
| 21  | docs: OpenAPI 3.1 spec and Swagger UI                               | 148/148 in 1 of 5 full runs (others: DB connection stalls + 1 pre-existing clock bug); spec vs routes, examples and real responses checked; 4 mutations caught; live login + journey over HTTP | ✅        |
| 22  | fix: take every timestamp from the database clock                   | 152/152 (1 of 2 full runs; the other hit the DB connection stall); app clock faked to 2000 → all timestamps still DB time; 2 mutations caught                                                  | ✅        |
| 23  | chore: production readiness                                         | production tests 8/8 in 5 consecutive runs; 6 mutations/gaps caught; live outage → 503 on every DB route; full suite 159/159 once, later runs hit standby/DB connection stalls                 | ✅        |
| 24  | feat(web): frontend foundation and design system                    | api client + boundary tests; server-only mutation breaks the build; build clean; live: page, assets and seeded API data served; rendered UI not yet reviewed in a browser                      | ✅        |
| 25  | feat(web): registration, login and session-aware navigation         | open-redirect guard 10 unit tests (mutation caught); login/register/openapi integration 24/24; typecheck, lint, clean build; live: register, duplicate, validation, bad/good login, session    | ✅        |
| 26  | feat(web): concert discovery and details                            | list/filter query helpers 11 unit tests (mutation caught); unit 40/40; typecheck, lint, clean build; live: list, city filter, bad page, details, unknown id, availability on DB clock          | ⏳        |

## Planned (not started)

| #     | Commit     | Delivers                                                                 |
| ----- | ---------- | ------------------------------------------------------------------------ |
| 27–30 | frontend   | reservation + countdown, my tickets, organizer dashboard, Playwright e2e |
| 31    | deployment | Vercel + Neon, verified live                                             |

The list is a plan, not a promise: a commit is only suggested when the code exists and its checks
pass.
