import { getDb } from "@/server/db/client";
import type { Concert, User } from "@/generated/prisma/client";

export const db = () => getDb();

// TRUNCATE (not DELETE) so the append-only ledger trigger does not block the reset.
export async function resetDb(): Promise<void> {
  await db().$executeRawUnsafe(
    `TRUNCATE "InventoryLedger", "IdempotencyRecord", "Booking", "Hold", "Concert", "User", "RateLimit" CASCADE`,
  );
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
 * Opens `n` pool connections up front. Concurrency tests call this so they measure lock
 * contention between transactions, not connection setup. Opening many connections at once
 * through Docker Desktop on Windows occasionally stalls (see ARCHITECTURE.md, Testing).
 */
export async function warmPool(n: number): Promise<void> {
  await Promise.all(Array.from({ length: n }, () => db().$queryRaw`SELECT 1 FROM pg_sleep(0.05)`));
}
