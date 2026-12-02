import { beforeEach, describe, expect, it } from "vitest";
import { createConcert, createUser, db, resetDb } from "../helpers/db";

// These tests prove the database itself enforces the rules, independent of application code.

const inTenMinutes = () => new Date(Date.now() + 10 * 60_000);

function createHold(userId: string, concertId: string, quantity = 2) {
  return db().hold.create({ data: { userId, concertId, quantity, expiresAt: inTenMinutes() } });
}

beforeEach(resetDb);

describe("User", () => {
  it("rejects a non-lowercase email, so uniqueness is case-insensitive", async () => {
    await expect(createUser({ email: "Bob@Test.local" })).rejects.toThrow(
      /User_email_lowercase_check/,
    );
  });
});

describe("Concert inventory", () => {
  it("rejects availableTickets above capacity", async () => {
    await expect(createConcert({ capacity: 5, availableTickets: 6 })).rejects.toThrow(
      /Concert_available_range_check/,
    );
  });

  it("rejects an update that would oversell (G1 backstop)", async () => {
    const concert = await createConcert({ capacity: 5 });
    await expect(
      db()
        .$executeRaw`UPDATE "Concert" SET "availableTickets" = "availableTickets" - 6 WHERE id = ${concert.id}::uuid`,
    ).rejects.toThrow(/Concert_available_range_check/);
    const after = await db().concert.findUniqueOrThrow({ where: { id: concert.id } });
    expect(after.availableTickets).toBe(5);
  });
});

describe("Hold", () => {
  it("rejects a hold of zero tickets", async () => {
    const user = await createUser();
    const concert = await createConcert();
    await expect(createHold(user.id, concert.id, 0)).rejects.toThrow(
      /Hold_quantity_positive_check/,
    );
  });

  it("indexes only ACTIVE holds for expiry (partial index)", async () => {
    const [index] = await db().$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE indexname = 'Hold_active_expiry_idx'`;
    expect(index.indexdef).toMatch(/WHERE \(status = 'ACTIVE'/);
  });
});

describe("Booking", () => {
  it("allows at most one booking per hold", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const hold = await createHold(user.id, concert.id);
    const data = { userId: user.id, concertId: concert.id, holdId: hold.id, quantity: 2 };
    await db().booking.create({ data });
    await expect(db().booking.create({ data })).rejects.toThrow(/holdId/);
    expect(await db().booking.count()).toBe(1);
  });
});

describe("IdempotencyRecord", () => {
  it("is unique per user and key, but keys are not shared between users", async () => {
    const ann = await createUser();
    const bob = await createUser();
    const concert = await createConcert();
    const hold = await createHold(ann.id, concert.id);
    const booking = await db().booking.create({
      data: { userId: ann.id, concertId: concert.id, holdId: hold.id, quantity: 2 },
    });
    const record = (userId: string) => ({
      userId,
      idempotencyKey: "key-1",
      requestHash: "a".repeat(64),
      bookingId: booking.id,
    });

    await db().idempotencyRecord.create({ data: record(ann.id) });
    await expect(db().idempotencyRecord.create({ data: record(ann.id) })).rejects.toThrow(
      /idempotencyKey/,
    );
    await expect(db().idempotencyRecord.create({ data: record(bob.id) })).resolves.toBeDefined();
  });
});

describe("InventoryLedger", () => {
  it("keeps capacity + SUM(ledger) equal to availableTickets after hold and confirm", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });

    // Written the way the engine will write it: decrement, hold, ledger; then confirm.
    await db().concert.update({
      where: { id: concert.id },
      data: { availableTickets: { decrement: 2 } },
    });
    const hold = await createHold(user.id, concert.id, 2);
    await db().inventoryLedger.create({
      data: { concertId: concert.id, holdId: hold.id, operation: "HOLD_CREATED", quantity: -2 },
    });
    const booking = await db().booking.create({
      data: { userId: user.id, concertId: concert.id, holdId: hold.id, quantity: 2 },
    });
    await db().inventoryLedger.create({
      data: {
        concertId: concert.id,
        bookingId: booking.id,
        operation: "BOOKING_CONFIRMED",
        quantity: 0,
      },
    });

    const [row] = await db().$queryRaw<{ available: number; expected: bigint }[]>`
      SELECT c."availableTickets" AS available, c.capacity + COALESCE(SUM(l.quantity), 0) AS expected
      FROM "Concert" c LEFT JOIN "InventoryLedger" l ON l."concertId" = c.id
      WHERE c.id = ${concert.id}::uuid GROUP BY c.id`;
    expect(row.available).toBe(8);
    expect(Number(row.expected)).toBe(8);
  });

  it("rejects a HOLD_CREATED entry with the wrong sign", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const hold = await createHold(user.id, concert.id);
    await expect(
      db().inventoryLedger.create({
        data: { concertId: concert.id, holdId: hold.id, operation: "HOLD_CREATED", quantity: 2 },
      }),
    ).rejects.toThrow(/InventoryLedger_operation_shape_check/);
  });

  it("is append-only: updates and deletes are rejected", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const hold = await createHold(user.id, concert.id);
    const entry = await db().inventoryLedger.create({
      data: { concertId: concert.id, holdId: hold.id, operation: "HOLD_CREATED", quantity: -2 },
    });

    await expect(
      db().inventoryLedger.update({ where: { id: entry.id }, data: { quantity: -1 } }),
    ).rejects.toThrow(/append-only/);
    await expect(db().inventoryLedger.delete({ where: { id: entry.id } })).rejects.toThrow(
      /append-only/,
    );
    expect(await db().inventoryLedger.count()).toBe(1);
  });
});
