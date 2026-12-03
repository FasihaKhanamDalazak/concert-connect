import { getDb } from "@/server/db/client";
import type { Concert, User } from "@/generated/prisma/client";

export const db = () => getDb();

// TRUNCATE (not DELETE) so the append-only ledger trigger does not block the reset.
// lock_timeout: if another session still holds a lock, fail in 10s and say who, instead of hanging.
export async function resetDb(): Promise<void> {
  try {
    await db().$transaction([
      db().$executeRawUnsafe(`SET LOCAL lock_timeout = '10s'`),
      db().$executeRawUnsafe(
        `TRUNCATE "InventoryLedger", "IdempotencyRecord", "Booking", "Hold", "Concert", "User", "RateLimit" CASCADE`,
      ),
    ]);
  } catch (err) {
    const sessions = await db().$queryRaw<unknown[]>`
      SELECT pid, state, wait_event_type, (now() - xact_start)::text AS xact_age, left(query, 120) AS query
      FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid() AND state <> 'idle'`;
    throw new Error(`resetDb failed: ${String(err)}
Other sessions: ${JSON.stringify(sessions)}`);
  }
}

let seq = 0;

export function createUser(overrides: Partial<User> = {}): Promise<User> {
  seq += 1;
  return db().user.create({
    data: {
      name: `User ${seq}`,
      email: `user${seq}@test.local`,
      passwordHash: "not-a-real-hash",
      ...overrides,
    },
  });
}

export async function createConcert(
  overrides: Partial<Concert> & { capacity?: number } = {},
): Promise<Concert> {
  const organizerId = overrides.organizerId ?? (await createUser({ role: "ORGANIZER" })).id;
  const capacity = overrides.capacity ?? 10;
  return db().concert.create({
    data: {
      title: "Test Concert",
      artistName: "Test Artist",
      venueName: "Test Hall",
      city: "Test City",
      startsAt: new Date(Date.now() + 86_400_000),
      availableTickets: capacity,
      ...overrides,
      capacity,
      organizerId,
    },
  });
}

/**
 * Opens n pool connections at once so a race measures lock contention, not connection setup.
 *
 * Locally, Docker Desktop on Windows occasionally leaves a new TCP connection hanging before it
 * reaches Postgres (reproduced with plain `pg`, no app code; see ARCHITECTURE.md > Testing). A
 * round with such a hang takes the full connect timeout, long enough for the other connections
 * to hit the pool's idle timeout, so a hung round is retried as a whole: warming only finishes
 * after a clean round, when all n connections were just used. Only that connect-timeout is
 * retried; the race itself runs with no retries.
 */
export async function warmPool(n: number): Promise<void> {
  for (let round = 1; ; round++) {
    const results = await Promise.allSettled(
      Array.from({ length: n }, () => db().$queryRaw`SELECT 1 FROM pg_sleep(0.05)`),
    );
    const failures = results.flatMap((r) => (r.status === "rejected" ? [r.reason] : []));
    if (failures.length === 0) return;
    const onlyConnectTimeouts = failures.every((e) =>
      String(e).includes("timeout exceeded when trying to connect"),
    );
    if (round >= 3 || !onlyConnectTimeouts) throw failures[0];
  }
}
