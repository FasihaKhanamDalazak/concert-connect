import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cancelBooking, confirmHold } from "@/server/services/bookings";
import { getAvailability, listConcerts, updateConcert } from "@/server/services/concerts";
import { cancelHold, createHold } from "@/server/services/holds";
import { registerUser } from "@/server/services/users";
import { createConcert, createUser, db, resetDb } from "../helpers/db";

const APP_CLOCK = new Date("2000-01-01T00:00:00Z"); // 27 years behind the database

/** Every stored timestamp, from every table, straight from the database, with the DB's now(). */
async function allTimestamps() {
  return db().$queryRaw<{ src: string; ts: Date; now: Date }[]>`
    SELECT src, ts, now() AS now FROM (
      SELECT 'User.createdAt' AS src, "createdAt" AS ts FROM "User"
      UNION ALL SELECT 'User.updatedAt', "updatedAt" FROM "User"
      UNION ALL SELECT 'Concert.createdAt', "createdAt" FROM "Concert"
      UNION ALL SELECT 'Concert.updatedAt', "updatedAt" FROM "Concert"
      UNION ALL SELECT 'Hold.createdAt', "createdAt" FROM "Hold"
      UNION ALL SELECT 'Hold.updatedAt', "updatedAt" FROM "Hold"
      UNION ALL SELECT 'Booking.createdAt', "createdAt" FROM "Booking"
      UNION ALL SELECT 'Booking.updatedAt', "updatedAt" FROM "Booking"
      UNION ALL SELECT 'IdempotencyRecord.createdAt', "createdAt" FROM "IdempotencyRecord"
      UNION ALL SELECT 'InventoryLedger.createdAt', "createdAt" FROM "InventoryLedger"
    ) t`;
}

beforeEach(async () => {
  await resetDb();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("every timestamp comes from the database clock", () => {
  it("even when the app server's clock is 27 years off", async () => {
    // Set up with the real clock, then skew only Date (what Prisma's now() default reads).
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    vi.useFakeTimers({ toFake: ["Date"], now: APP_CLOCK });
    expect(new Date().getUTCFullYear()).toBe(2000);

    await registerUser({
      name: "Skewed",
      email: "skew@t.l",
      password: "long-enough-pw",
      role: "USER",
    });
    const hold = await createHold(user.id, concert.id, 2);
    const { booking } = await confirmHold(user.id, hold.id, "k");
    await cancelBooking(booking.id, user.id);
    const other = await createHold(user.id, concert.id, 1);
    await cancelHold(other.id, user.id);
    await updateConcert(concert.id, concert.organizerId, { capacity: 12 }); // Prisma update → trigger

    const rows = await allTimestamps();
    const wrong = rows.filter((r) => Math.abs(r.ts.getTime() - r.now.getTime()) > 60_000);
    expect(wrong.map((r) => `${r.src}=${r.ts.toISOString()}`)).toEqual([]);
    expect(new Set(rows.map((r) => r.src)).size).toBe(10); // every column was written
  });

  it("updatedAt moves on every update, by the database clock, even when Prisma does the update", async () => {
    const concert = await createConcert();
    await db()
      .$executeRaw`UPDATE "Concert" SET "updatedAt" = '2001-01-01' WHERE id = ${concert.id}::uuid`;
    vi.useFakeTimers({ toFake: ["Date"], now: APP_CLOCK });
    await db().concert.update({ where: { id: concert.id }, data: { title: "Renamed" } });

    const [{ ts, now }] = await db().$queryRaw<{ ts: Date; now: Date }[]>`
      SELECT "updatedAt" AS ts, now() FROM "Concert" WHERE id = ${concert.id}::uuid`;
    expect(Math.abs(ts.getTime() - now.getTime())).toBeLessThan(60_000);
  });

  it("'upcoming' and availability asOf use the database clock", async () => {
    const past = await createConcert({
      title: "Past",
      startsAt: new Date(Date.now() - 86_400_000),
    });
    await createConcert({ title: "Future" });
    vi.useFakeTimers({ toFake: ["Date"], now: APP_CLOCK });

    const { concerts } = await listConcerts({ page: 1, pageSize: 20 });
    expect(concerts.map((c) => c.title)).toEqual(["Future"]); // the app clock would call "Past" upcoming
    const { asOf } = await getAvailability(past.id, null);
    expect(asOf.getUTCFullYear()).toBeGreaterThan(2000);
  });

  it("the ledger has a definite order even for rows written in the same transaction", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    const a = await createHold(user.id, concert.id, 1);
    const b = await createHold(user.id, concert.id, 1);
    // Both overdue; the next hold's lazy expiry releases them in one statement (same now()).
    await db().$executeRaw`
      UPDATE "Hold" SET "createdAt" = now() - interval '11 minutes', "expiresAt" = now() - interval '1 minute'
      WHERE id IN (${a.id}::uuid, ${b.id}::uuid)`;
    await createHold(user.id, concert.id, 1);

    const ledger = await db().inventoryLedger.findMany({ orderBy: { sequence: "asc" } });
    expect(ledger.map((l) => l.operation)).toEqual([
      "HOLD_CREATED",
      "HOLD_CREATED",
      "HOLD_EXPIRED",
      "HOLD_EXPIRED",
      "HOLD_CREATED",
    ]);
    // Same transaction → same timestamp; only the sequence tells them apart.
    expect(ledger[2].createdAt.getTime()).toBe(ledger[4].createdAt.getTime());
    expect(new Set(ledger.map((l) => l.sequence)).size).toBe(5);
  });
});
