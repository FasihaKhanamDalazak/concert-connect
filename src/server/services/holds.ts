import { z } from "zod";
import type { ConcertStatus, HoldStatus } from "@/generated/prisma/client";
import { getDb, INVENTORY_TX_OPTIONS } from "../db/client";
import { getEnv } from "../env";
import { AppError, notFound } from "../errors";
import { isUuid } from "./concerts";
import { expireOverdueHolds } from "./expiry";

export const CreateHoldInput = z.object({ quantity: z.number().int().min(1) });

export type HoldView = {
  id: string;
  userId: string;
  concertId: string;
  quantity: number;
  status: HoldStatus;
  expiresAt: Date;
  createdAt: Date;
};

/**
 * Reserve `quantity` tickets for `userId`. The only path that takes tickets out of inventory.
 *
 * One transaction, READ COMMITTED, following the locking protocol in ARCHITECTURE.md:
 * lock the concert row, release overdue holds, decrement conditionally, insert the hold and its
 * ledger entry.
 * The conditional UPDATE (not an earlier read) decides whether tickets are available.
 */
export async function createHold(userId: string, concertId: string, quantity: number) {
  if (!isUuid(concertId)) throw notFound("Concert not found");
  const { MAX_TICKETS_PER_HOLD, HOLD_DURATION_MINUTES } = getEnv();
  if (quantity > MAX_TICKETS_PER_HOLD) {
    throw new AppError(422, "VALIDATION_ERROR", "Request validation failed", {
      fieldErrors: { quantity: [`At most ${MAX_TICKETS_PER_HOLD} tickets per hold`] },
    });
  }

  return getDb().$transaction(async (tx) => {
    // 1. Lock the concert row: all inventory writers for this concert queue here.
    const [concert] = await tx.$queryRaw<
      { status: ConcertStatus; started: boolean; availableTickets: number }[]
    >`
      SELECT status, "startsAt" <= now() AS started, "availableTickets"
      FROM "Concert" WHERE id = ${concertId}::uuid FOR UPDATE`;
    if (!concert || concert.status === "DRAFT") throw notFound("Concert not found");
    if (concert.status === "CANCELLED") {
      throw new AppError(409, "CONCERT_CANCELLED", "This concert has been cancelled");
    }
    if (concert.started) {
      throw new AppError(409, "CONCERT_UNAVAILABLE", "This concert has already started");
    }

    // 2. Lazy expiry: tickets from overdue holds go back before we check what is left.
    const released = await expireOverdueHolds(tx, concertId);

    // 3. Conditional decrement: succeeds only if enough tickets remain.
    const updated = await tx.$executeRaw`
      UPDATE "Concert"
      SET "availableTickets" = "availableTickets" - ${quantity}, "updatedAt" = now()
      WHERE id = ${concertId}::uuid AND "availableTickets" >= ${quantity}`;
    if (updated !== 1) {
      throw new AppError(409, "INSUFFICIENT_INVENTORY", "Not enough tickets available", {
        requested: quantity,
        available: concert.availableTickets + released.tickets,
      });
    }

    // 4. The hold, timed by the database clock.
    const [hold] = await tx.$queryRaw<HoldView[]>`
      INSERT INTO "Hold" ("userId", "concertId", quantity, "expiresAt", "updatedAt")
      VALUES (${userId}::uuid, ${concertId}::uuid, ${quantity},
              now() + make_interval(mins => ${HOLD_DURATION_MINUTES}::int), now())
      RETURNING id, "userId", "concertId", quantity, status, "expiresAt", "createdAt"`;

    // 5. Audit trail: quantity is the signed change to availableTickets.
    await tx.$executeRaw`
      INSERT INTO "InventoryLedger" ("concertId", "holdId", operation, quantity)
      VALUES (${concertId}::uuid, ${hold.id}::uuid, 'HOLD_CREATED', ${-quantity})`;

    return hold;
  }, INVENTORY_TX_OPTIONS);
}

/**
 * A user sees only their own holds; anyone else's hold is "not found".
 * An overdue hold is reported as EXPIRED (database clock) even before anything has released it.
 */
export async function getHold(holdId: string, userId: string) {
  if (!isUuid(holdId)) throw notFound("Hold not found");
  const [hold] = await getDb().$queryRaw<HoldView[]>`
    SELECT id, "userId", "concertId", quantity, "expiresAt", "createdAt",
      CASE WHEN status = 'ACTIVE' AND "expiresAt" <= now() THEN 'EXPIRED' ELSE status::text END
        AS status
    FROM "Hold" WHERE id = ${holdId}::uuid`;
  if (!hold || hold.userId !== userId) throw notFound("Hold not found");
  return hold;
}
