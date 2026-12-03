import { createHash } from "node:crypto";
import { z } from "zod";
import { Prisma, type ConcertStatus } from "@/generated/prisma/client";
import { getDb, INVENTORY_TX_OPTIONS } from "../db/client";
import { AppError, badRequest, notFound, validationError } from "../errors";
import { isUuid } from "./concerts";
import { expireOverdueHolds } from "./expiry";

/** Visible ASCII, 1-255 chars (a UUID from the client is the expected shape). */
const IdempotencyKeySchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\x21-\x7E]+$/, "Must be visible ASCII characters");

export function parseIdempotencyKey(req: Request): string {
  const raw = req.headers.get("idempotency-key");
  if (raw === null) throw badRequest("Idempotency-Key header is required");
  const parsed = IdempotencyKeySchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError({
      fieldErrors: { "Idempotency-Key": parsed.error.issues.map((i) => i.message) },
    });
  }
  return parsed.data;
}

const bookingSelect = {
  id: true,
  userId: true,
  concertId: true,
  holdId: true,
  quantity: true,
  status: true,
  createdAt: true,
} as const;

export type BookingView = Prisma.BookingGetPayload<{ select: typeof bookingSelect }>;

/** What the key is bound to. Same key + different hold => 409. */
const requestHash = (holdId: string) =>
  createHash("sha256").update(`POST /api/holds/${holdId}/confirm`).digest("hex");

/**
 * Earlier result for this user + key: the original booking if the request matches,
 * 409 if the key was used for a different request, null if the key is new.
 */
async function findReplay(
  db: Prisma.TransactionClient,
  userId: string,
  key: string,
  hash: string,
): Promise<BookingView | null> {
  const record = await db.idempotencyRecord.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey: key } },
    select: { requestHash: true, booking: { select: bookingSelect } },
  });
  if (!record) return null;
  if (record.requestHash !== hash) {
    throw new AppError(
      409,
      "IDEMPOTENCY_KEY_REUSED",
      "This Idempotency-Key was already used for a different request",
    );
  }
  return record.booking;
}

/**
 * Turns the caller's ACTIVE hold into a booking, exactly once per Idempotency-Key.
 *
 * One transaction under the concert lock (the same lock every inventory writer takes first):
 * replay check, lazy expiry, hold ACTIVE -> CONFIRMED, booking, ledger, idempotency record.
 * Tickets were already taken out of inventory by the hold, so availableTickets does not change.
 */
export async function confirmHold(
  userId: string,
  holdId: string,
  key: string,
): Promise<{ booking: BookingView; replayed: boolean }> {
  if (!isUuid(holdId)) throw notFound("Hold not found");
  const hash = requestHash(holdId);

  try {
    const result = await getDb().$transaction(async (tx) => {
      // A hold's owner and concert never change, so reading them before the lock is safe.
      const hold = await tx.hold.findUnique({
        where: { id: holdId },
        select: { userId: true, concertId: true },
      });
      if (!hold || hold.userId !== userId) throw notFound("Hold not found");

      const [concert] = await tx.$queryRaw<{ status: ConcertStatus; started: boolean }[]>`
        SELECT status, "startsAt" <= now() AS started
        FROM "Concert" WHERE id = ${hold.concertId}::uuid FOR UPDATE`;

      // Checked after the lock: a retry that was queued behind the first attempt sees its record.
      const replay = await findReplay(tx, userId, key, hash);
      if (replay) return { booking: replay, replayed: true };

      // Confirm vs expiry: whichever takes the concert lock first wins; never both.
      await expireOverdueHolds(tx, hold.concertId);
      const current = await tx.hold.findUniqueOrThrow({
        where: { id: holdId },
        select: { status: true, quantity: true },
      });
      // Return instead of throwing, so the expiry above commits and the tickets go back now.
      if (current.status === "EXPIRED") return "EXPIRED" as const;
      if (current.status !== "ACTIVE") {
        throw new AppError(
          409,
          "HOLD_NOT_ACTIVE",
          `This hold is already ${current.status.toLowerCase()}`,
          {
            status: current.status,
          },
        );
      }
      if (concert.status === "CANCELLED") {
        throw new AppError(409, "CONCERT_CANCELLED", "This concert has been cancelled");
      }
      if (concert.started) {
        throw new AppError(409, "CONCERT_UNAVAILABLE", "This concert has already started");
      }

      const updated = await tx.$executeRaw`
        UPDATE "Hold" SET status = 'CONFIRMED', "updatedAt" = now()
        WHERE id = ${holdId}::uuid AND status = 'ACTIVE'`;
      // Cannot miss under the concert lock; checked anyway so a lost lock fails cleanly.
      if (updated !== 1)
        throw new AppError(409, "HOLD_NOT_ACTIVE", "This hold is no longer active");
      const booking = await tx.booking.create({
        data: { userId, concertId: hold.concertId, holdId, quantity: current.quantity },
        select: bookingSelect,
      });
      await tx.inventoryLedger.create({
        data: {
          concertId: hold.concertId,
          holdId,
          bookingId: booking.id,
          operation: "BOOKING_CONFIRMED",
          quantity: 0,
        },
      });
      await tx.idempotencyRecord.create({
        data: { userId, idempotencyKey: key, requestHash: hash, bookingId: booking.id },
      });
      return { booking, replayed: false };
    }, INVENTORY_TX_OPTIONS);

    if (result === "EXPIRED") {
      throw new AppError(409, "HOLD_EXPIRED", "This hold has expired; its tickets were released");
    }
    return result;
  } catch (err) {
    // The same key was used at the same moment for a hold of another concert (a different lock):
    // the unique (userId, key) index let only one through. Answer as a retry would be answered.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const replay = await findReplay(getDb(), userId, key, hash);
      if (replay) return { booking: replay, replayed: true };
    }
    throw err;
  }
}

const bookingWithConcert = {
  ...bookingSelect,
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
} as const;

/** The caller's bookings, newest first. */
export function listBookings(userId: string) {
  return getDb().booking.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: bookingWithConcert,
  });
}

/** A user sees only their own bookings; anyone else's is "not found". */
export async function getBooking(bookingId: string, userId: string) {
  if (!isUuid(bookingId)) throw notFound("Booking not found");
  const booking = await getDb().booking.findUnique({
    where: { id: bookingId },
    select: bookingWithConcert,
  });
  if (!booking || booking.userId !== userId) throw notFound("Booking not found");
  return booking;
}

/**
 * The owner cancels a CONFIRMED booking and its tickets go back on sale. Same protocol as every
 * inventory writer: lock the concert, then a conditional CONFIRMED -> CANCELLED update whose row
 * count decides who wins, so parallel cancels release the tickets exactly once.
 */
export async function cancelBooking(bookingId: string, userId: string) {
  if (!isUuid(bookingId)) throw notFound("Booking not found");

  return getDb().$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { userId: true, concertId: true },
    });
    if (!booking || booking.userId !== userId) throw notFound("Booking not found");
    const [concert] = await tx.$queryRaw<{ started: boolean }[]>`
      SELECT "startsAt" <= now() AS started
      FROM "Concert" WHERE id = ${booking.concertId}::uuid FOR UPDATE`;
    if (concert.started) {
      throw new AppError(409, "CONCERT_UNAVAILABLE", "This concert has already started");
    }

    const [cancelled] = await tx.$queryRaw<{ quantity: number }[]>`
      UPDATE "Booking" SET status = 'CANCELLED', "updatedAt" = now()
      WHERE id = ${bookingId}::uuid AND status = 'CONFIRMED'
      RETURNING quantity`;
    if (!cancelled) {
      throw new AppError(409, "BOOKING_ALREADY_CANCELLED", "This booking is already cancelled");
    }

    await tx.$executeRaw`
      UPDATE "Concert"
      SET "availableTickets" = "availableTickets" + ${cancelled.quantity}, "updatedAt" = now()
      WHERE id = ${booking.concertId}::uuid`;
    await tx.inventoryLedger.create({
      data: {
        concertId: booking.concertId,
        bookingId,
        operation: "BOOKING_CANCELLED",
        quantity: cancelled.quantity,
      },
    });
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: bookingWithConcert });
  }, INVENTORY_TX_OPTIONS);
}
