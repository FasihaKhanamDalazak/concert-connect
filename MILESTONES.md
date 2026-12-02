# Milestones

One milestone = one reviewed commit, and each commit is a complete, meaningful unit of work (a feature together with its tests), not an artificial slice. "Committed" is ticked by the project owner after they commit
it personally.

Legend: ✅ done · ⏳ pending

| #   | Commit (suggested message)                                          | Tests / checks                                                   | Committed |
| --- | ------------------------------------------------------------------- | ---------------------------------------------------------------- | --------- |
| 1   | chore: initialize Next.js app with strict TypeScript                | build, lint, typecheck                                           | ✅        |
| 2   | chore: add Prettier and lint/format scripts                         | lint, typecheck, format:check                                    | ✅        |
| 3   | chore: add Zod-validated environment configuration                  | lint, typecheck, manual valid/invalid run                        | ✅        |
| 4   | feat: add typed application errors and route helpers                | lint, typecheck, manual status-code run                          | ✅        |
| 5   | docs: add README and MILESTONES                                     | format:check                                                     | ✅        |
| 6   | feat: configure PostgreSQL and Prisma                               | generate, DB connection via app client                           | ✅        |
| 7   | feat: add Prisma schema, client and User model                      | migration applied, 5 constraint checks in psql                   | ✅        |
| 8   | feat: add Concert model with inventory check constraints            | migration applied, 8 constraint checks in psql                   | ✅        |
| 9   | feat: add Hold model with partial expiry index                      | migration applied, no drift, 7 checks in psql                    | ✅        |
| 10  | feat: add Booking model with one-booking-per-hold constraint        | migration applied, no drift, 6 checks in psql                    | ✅        |
| 11  | feat: complete schema with idempotency records and inventory ledger | migration applied, no drift, 10 checks + ledger scenario in psql | ⏳        |

## Planned (not started)

| #     | Commit                                                          | Delivers                                                                                                      |
| ----- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 12    | test: add Vitest integration harness on real PostgreSQL         | test DB migration, reset between tests, first schema tests                                                    |
| 13    | feat: user registration with password hashing and rate limiting | register API, bcryptjs, Postgres-backed limiter, tests                                                        |
| 14    | feat: Auth.js login, sessions and role guards                   | login/session, user and organizer guards, tests                                                               |
| 15    | feat: concert management APIs                                   | create, list, detail, owner-only update, availability, tests                                                  |
| 16    | feat: transactional ticket holds with row-level locking         | hold engine + 100-user last-seat race test                                                                    |
| 17    | feat: hold expiration with lazy expiry and sweeper              | both paths + multi-worker and confirm-vs-expire race tests                                                    |
| 18    | feat: idempotent booking confirmation                           | Idempotency-Key handling + concurrent retry tests                                                             |
| 19    | feat: hold and booking cancellation                             | ownership checks, inventory release, tests                                                                    |
| 20    | feat: inventory reconciliation and organizer views              | diagnostic queries, organizer holds/bookings, tests                                                           |
| 21    | docs: OpenAPI 3.1 spec and Swagger UI                           | /api/docs and /api/openapi.json with working cookie auth                                                      |
| 22    | chore: production readiness                                     | health endpoint, Neon config, error handling                                                                  |
| 23–29 | frontend                                                        | foundation, auth, discovery/details, reservation + countdown, my tickets, organizer dashboard, Playwright e2e |
| 30    | deployment                                                      | Vercel + Neon, verified live                                                                                  |

The list is a plan, not a promise: a commit is only suggested when the code exists and its checks
pass.
