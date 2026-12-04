import { z } from "zod";
import type { ConcertStatus, HoldStatus } from "@/generated/prisma/client";
import { dbNow, getDb, INVENTORY_TX_OPTIONS } from "../db/client";
import { getEnv } from "../env";
import { AppError, notFound } from "../errors";
import { isUuid, MAX_CAPACITY } from "./concerts";
import { expireOverdueHolds } from "./expiry";

// No per-order cap: a fan may take every ticket left. MAX_CAPACITY only keeps the number sane.
export const CreateHoldInput = z.object({ quantity: z.number().int().min(1).max(MAX_CAPACITY) });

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
  const { HOLD_DURATION_MINUTES } = getEnv();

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

/**
 * The caller's holds that still count against inventory, soonest to expire first. Overdue holds
 * are left out by the database clock even before the sweeper has released them (expiry on read).
 */
export async function listUserHolds(userId: string) {
  return getDb().hold.findMany({
    where: { userId, status: "ACTIVE", expiresAt: { gt: await dbNow() } },
    orderBy: { expiresAt: "asc" },
    select: {
      id: true,
      userId: true,
      concertId: true,
      quantity: true,
      status: true,
      expiresAt: true,
      createdAt: true,
      concert: {
        select: {
          id: true,
          title: true,
          artistName: true,
          venueName: true,
          city: true,
          startsAt: true,
        },
      },
    },
  });
}

/**
 * The owner gives an ACTIVE hold back. Same protocol as every inventory writer: lock the concert,
 * release overdue holds, then a conditional ACTIVE -> CANCELLED update whose row count decides
 * who wins (a second cancel, a confirm or an expiry can never release the same tickets twice).
 */
export async function cancelHold(holdId: string, userId: string) {
  if (!isUuid(holdId)) throw notFound("Hold not found");

  const result = await getDb().$transaction(async (tx) => {
    // A hold's owner and concert never change, so reading them before the lock is safe.
    const hold = await tx.hold.findUnique({
      where: { id: holdId },
      select: { userId: true, concertId: true },
    });
    if (!hold || hold.userId !== userId) throw notFound("Hold not found");
    await tx.$queryRaw`SELECT 1 FROM "Concert" WHERE id = ${hold.concertId}::uuid FOR UPDATE`;

    await expireOverdueHolds(tx, hold.concertId);
    const [cancelled] = await tx.$queryRaw<HoldView[]>`
      UPDATE "Hold" SET status = 'CANCELLED', "updatedAt" = now()
      WHERE id = ${holdId}::uuid AND status = 'ACTIVE'
      RETURNING id, "userId", "concertId", quantity, status, "expiresAt", "createdAt"`;
    if (!cancelled) {
      const { status } = await tx.hold.findUniqueOrThrow({
        where: { id: holdId },
        select: { status: true },
      });
      // Return instead of throwing, so a just-done expiry commits and the tickets go back now.
      return { ok: false as const, status };
    }

    await tx.$executeRaw`
      UPDATE "Concert"
      SET "availableTickets" = "availableTickets" + ${cancelled.quantity}, "updatedAt" = now()
      WHERE id = ${hold.concertId}::uuid`;
    await tx.$executeRaw`
      INSERT INTO "InventoryLedger" ("concertId", "holdId", operation, quantity)
      VALUES (${hold.concertId}::uuid, ${holdId}::uuid, 'HOLD_CANCELLED', ${cancelled.quantity})`;
    return { ok: true as const, hold: cancelled };
  }, INVENTORY_TX_OPTIONS);

  if (!result.ok) {
    const { status } = result;
    if (status === "EXPIRED") {
      throw new AppError(409, "HOLD_EXPIRED", "This hold has expired; its tickets were released");
    }
    throw new AppError(409, "HOLD_NOT_ACTIVE", `This hold is already ${status.toLowerCase()}`, {
      status,
    });
  }
  return result.hold;
}
