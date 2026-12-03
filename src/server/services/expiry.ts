import type { Prisma } from "@/generated/prisma/client";
import { INVENTORY_TX_OPTIONS, getDb } from "../db/client";

/**
 * Releases ACTIVE holds of one concert in one statement: set the new status, write the ledger
 * row, give the tickets back.
 *
 * The caller MUST already hold the concert row lock (SELECT ... FOR UPDATE), so this follows the
 * same lock order as every other inventory writer. The `status = 'ACTIVE'` condition makes the
 * release exactly-once: a hold someone else already expired, confirmed or cancelled is skipped.
 */
async function releaseActiveHolds(
  tx: Prisma.TransactionClient,
  concertId: string,
  mode: "EXPIRED" | "CANCELLED",
): Promise<{ holds: number; tickets: number }> {
  const op = mode === "EXPIRED" ? "HOLD_EXPIRED" : "HOLD_CANCELLED";
  const [row] = await tx.$queryRaw<{ holds: number; tickets: number }[]>`
    WITH released_holds AS (
      UPDATE "Hold" SET status = ${mode}::"HoldStatus", "updatedAt" = now()
      WHERE "concertId" = ${concertId}::uuid AND status = 'ACTIVE'
        AND (${mode}::text = 'CANCELLED' OR "expiresAt" <= now())
      RETURNING id, quantity
    ), ledger AS (
      INSERT INTO "InventoryLedger" ("concertId", "holdId", operation, quantity)
      SELECT ${concertId}::uuid, id, ${op}::"LedgerOperation", quantity FROM released_holds
    ), released AS (
      UPDATE "Concert"
      SET "availableTickets" = "availableTickets" + (SELECT SUM(quantity) FROM released_holds),
          "updatedAt" = now()
      WHERE id = ${concertId}::uuid AND EXISTS (SELECT 1 FROM released_holds)
    )
    SELECT count(*)::int AS holds, COALESCE(SUM(quantity), 0)::int AS tickets
    FROM released_holds`;
  return row;
}

/** Lazy expiry: releases every overdue ACTIVE hold (database clock). Caller holds the lock. */
export const expireOverdueHolds = (tx: Prisma.TransactionClient, concertId: string) =>
  releaseActiveHolds(tx, concertId, "EXPIRED");

/** Concert cancellation: releases every ACTIVE hold. Caller holds the lock. */
export const cancelActiveHolds = (tx: Prisma.TransactionClient, concertId: string) =>
  releaseActiveHolds(tx, concertId, "CANCELLED");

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
