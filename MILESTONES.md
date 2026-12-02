# Milestones

One milestone = one reviewed commit. "Committed" is ticked by the project owner after they commit
it personally.

Legend: ✅ done · ⏳ pending

| #   | Commit (suggested message)                                   | Tests / checks                                 | Committed |
| --- | ------------------------------------------------------------ | ---------------------------------------------- | --------- |
| 1   | chore: initialize Next.js app with strict TypeScript         | build, lint, typecheck                         | ✅        |
| 2   | chore: add Prettier and lint/format scripts                  | lint, typecheck, format:check                  | ✅        |
| 3   | chore: add Zod-validated environment configuration           | lint, typecheck, manual valid/invalid run      | ✅        |
| 4   | feat: add typed application errors and route helpers         | lint, typecheck, manual status-code run        | ✅        |
| 5   | docs: add README and MILESTONES                              | format:check                                   | ✅        |
| 6   | feat: configure PostgreSQL and Prisma                        | generate, DB connection via app client         | ✅        |
| 7   | feat: add Prisma schema, client and User model               | migration applied, 5 constraint checks in psql | ✅        |
| 8   | feat: add Concert model with inventory check constraints     | migration applied, 8 constraint checks in psql | ✅        |
| 9   | feat: add Hold model with partial expiry index               | migration applied, no drift, 7 checks in psql  | ✅        |
| 10  | feat: add Booking model with one-booking-per-hold constraint | migration applied, no drift, 6 checks in psql  | ⏳        |

## Planned (not started)

- **B. Database:** 11 IdempotencyRecord · 12 InventoryLedger · 13 schema docs
  (ARCHITECTURE.md)
- **C. Auth:** 14 register + hashing · 15 Auth.js login/session · 16 guards + roles · 17
  Postgres-backed rate limiting (register/login only)
- **D. Concerts:** 18 create · 19 list/detail · 20 update (owner only) · 21 availability
- **E. Inventory:** 22 transactional hold · 23 lazy expiry · 24 sweeper · 25 hold cancel · 26
  idempotent confirm · 27 booking cancel · 28 reconciliation · 29 organizer views
- **F. API docs:** 30 OpenAPI schemas · 31 Swagger UI · 32 examples and errors
- **G. Tests:** 33 harness · 34 last-seat race · 35 expiry races · 36 idempotency · 37 ownership,
  cancellation, rollback (tests land right after each feature where possible)
- **H. Frontend and deployment:** 38+

The list is a plan, not a promise: a commit is only suggested when the code exists and its checks
pass.
