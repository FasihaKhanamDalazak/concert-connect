import type { Prisma } from "@/generated/prisma/client";
import { INVENTORY_TX_OPTIONS, getDb } from "../db/client";

/**
 * Releases every overdue ACTIVE hold of one concert, in one statement:
 * mark it EXPIRED, write a HOLD_EXPIRED ledger row, give the tickets back.
 *
 * The caller MUST already hold the concert row lock (SELECT ... FOR UPDATE), so expiry follows
 * the same lock order as every other inventory writer. The `status = 'ACTIVE'` condition makes
 * the release exactly-once: a hold that someone else already expired, confirmed or cancelled is
 * skipped. "Overdue" is judged by the database clock.
 */
export async function expireOverdueHolds(
  tx: Prisma.TransactionClient,
  concertId: string,
): Promise<{ holds: number; tickets: number }> {
  const [row] = await tx.$queryRaw<{ holds: number; tickets: number }[]>`
    WITH expired AS (
      UPDATE "Hold" SET status = 'EXPIRED', "updatedAt" = now()
      WHERE "concertId" = ${concertId}::uuid AND status = 'ACTIVE' AND "expiresAt" <= now()
      RETURNING id, quantity
    ), ledger AS (
      INSERT INTO "InventoryLedger" ("concertId", "holdId", operation, quantity)
      SELECT ${concertId}::uuid, id, 'HOLD_EXPIRED', quantity FROM expired
    ), released AS (
      UPDATE "Concert"
      SET "availableTickets" = "availableTickets" + (SELECT SUM(quantity) FROM expired),
          "updatedAt" = now()
      WHERE id = ${concertId}::uuid AND EXISTS (SELECT 1 FROM expired)
    )
    SELECT count(*)::int AS holds, COALESCE(SUM(quantity), 0)::int AS tickets FROM expired`;
  return row;
}

/** Concerts handled per sweep; the next run picks up the rest. */
export const SWEEP_BATCH = 200;

/**
 * Background sweeper: releases overdue holds for every concert that has some, one concert per
 * transaction, using the same lock as live requests. Safe to run many copies at once: they queue
 * on the concert lock, and the second one finds nothing left to expire.
 * Also deletes rate-limit windows that can no longer matter.
 */
export async function sweepExpiredHolds() {
  const db = getDb();
  const due = await db.$queryRaw<{ concertId: string }[]>`
    SELECT DISTINCT "concertId" FROM "Hold"
    WHERE status = 'ACTIVE' AND "expiresAt" <= now()
    LIMIT ${SWEEP_BATCH}`;

  let holds = 0;
  let tickets = 0;
  for (const { concertId } of due) {
    const r = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Concert" WHERE id = ${concertId}::uuid FOR UPDATE`;
      return expireOverdueHolds(tx, concertId);
    }, INVENTORY_TX_OPTIONS);
    holds += r.holds;
    tickets += r.tickets;
  }

  // Longest limiter window is 15 minutes; a day of margin is plenty.
  const rateLimitRowsDeleted = await db.$executeRaw`
    DELETE FROM "RateLimit" WHERE "windowStart" < now() - interval '1 day'`;

  return { concerts: due.length, holds, tickets, rateLimitRowsDeleted };
}
