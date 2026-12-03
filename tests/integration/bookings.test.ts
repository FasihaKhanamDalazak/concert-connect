import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getBookingRoute } from "@/app/api/bookings/[id]/route";
import { GET as listBookingsRoute } from "@/app/api/bookings/route";
import { POST as confirmRoute } from "@/app/api/holds/[id]/confirm/route";
import { AppError } from "@/server/errors";
import { confirmHold } from "@/server/services/bookings";
import { sweepExpiredHolds } from "@/server/services/expiry";
import { createHold } from "@/server/services/holds";
import { createConcert, createUser, db, resetDb, warmPool } from "../helpers/db";
import { expectInventoryConsistent } from "../helpers/inventory";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));
const loginAs = (id: string | null) =>
  auth.mockResolvedValue(id ? { user: { id, role: "USER", name: "x", email: "x@t.l" } } : null);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const confirmRequest = (key?: string) =>
  new Request("http://t/api/holds/x/confirm", {
    method: "POST",
    headers: key === undefined ? {} : { "idempotency-key": key },
  });

/** Sets a hold's expiry relative to the database clock, in milliseconds. */
async function setExpiry(holdId: string, offsetMs: number) {
  await db().$executeRaw`
    UPDATE "Hold" SET "createdAt" = now() - interval '11 minutes',
                      "expiresAt" = now() + make_interval(secs => ${offsetMs / 1000}::float8)
    WHERE id = ${holdId}::uuid`;
}

const codeOf = (r: PromiseSettledResult<unknown>) =>
  r.status === "fulfilled"
    ? "OK"
    : r.reason instanceof AppError
      ? r.reason.code
      : `UNEXPECTED: ${String(r.reason)}`;

beforeEach(async () => {
  await resetDb();
  auth.mockReset();
});

describe("confirmHold", () => {
  it("turns an active hold into a booking without changing availability", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    const hold = await createHold(user.id, concert.id, 3);

    const { booking, replayed } = await confirmHold(user.id, hold.id, "key-1");

    expect(replayed).toBe(false);
    expect(booking).toMatchObject({
      userId: user.id,
      holdId: hold.id,
      quantity: 3,
      status: "CONFIRMED",
    });
    expect((await db().hold.findUniqueOrThrow({ where: { id: hold.id } })).status).toBe(
      "CONFIRMED",
    );
    const ledger = await db().inventoryLedger.findMany({ orderBy: { createdAt: "asc" } });
    expect(ledger.map((l) => `${l.operation}:${l.quantity}`)).toEqual([
      "HOLD_CREATED:-3",
      "BOOKING_CONFIRMED:0",
    ]);
    const inv = await expectInventoryConsistent(concert.id);
    expect(inv).toMatchObject({ available: 7, active: 0, confirmed: 3 });
  });

  it("a retry with the same key returns the original booking and writes nothing", async () => {
    const user = await createUser();
    const hold = await createHold(user.id, (await createConcert()).id, 1);
    const first = await confirmHold(user.id, hold.id, "same-key");

    const again = await confirmHold(user.id, hold.id, "same-key");

    expect(again).toEqual({ booking: first.booking, replayed: true });
    expect(await db().booking.count()).toBe(1);
    expect(await db().idempotencyRecord.count()).toBe(1);
    expect(await db().inventoryLedger.count({ where: { operation: "BOOKING_CONFIRMED" } })).toBe(1);
  });

  it("the same key for a different hold is a 409, not a second booking", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const a = await createHold(user.id, concert.id, 1);
    const b = await createHold(user.id, concert.id, 1);
    await confirmHold(user.id, a.id, "k");

    await expect(confirmHold(user.id, b.id, "k")).rejects.toMatchObject({
      status: 409,
      code: "IDEMPOTENCY_KEY_REUSED",
    });
    expect((await db().hold.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("ACTIVE");
  });

  it("keys are per user: another user's key does not collide", async () => {
    const [u1, u2] = [await createUser(), await createUser()];
    const concert = await createConcert();
    await confirmHold(u1.id, (await createHold(u1.id, concert.id, 1)).id, "shared");
    const r = await confirmHold(u2.id, (await createHold(u2.id, concert.id, 1)).id, "shared");
    expect(r.replayed).toBe(false);
    expect(await db().booking.count()).toBe(2);
  });

  it("a new key on an already confirmed hold is 409 HOLD_NOT_ACTIVE", async () => {
    const user = await createUser();
    const hold = await createHold(user.id, (await createConcert()).id, 1);
    await confirmHold(user.id, hold.id, "k1");
    await expect(confirmHold(user.id, hold.id, "k2")).rejects.toMatchObject({
      code: "HOLD_NOT_ACTIVE",
      details: { status: "CONFIRMED" },
    });
    expect(await db().booking.count()).toBe(1);
  });

  it("an overdue hold cannot be confirmed: 409 HOLD_EXPIRED and its tickets are released", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 4 });
    const hold = await createHold(user.id, concert.id, 4);
    await setExpiry(hold.id, -60_000);

    await expect(confirmHold(user.id, hold.id, "late")).rejects.toMatchObject({
      code: "HOLD_EXPIRED",
    });
    expect(await db().booking.count()).toBe(0);
    expect(await db().idempotencyRecord.count()).toBe(0);
    // The failed confirm still committed the expiry: the tickets are back immediately.
    expect((await db().hold.findUniqueOrThrow({ where: { id: hold.id } })).status).toBe("EXPIRED");
    expect((await expectInventoryConsistent(concert.id)).available).toBe(4);
  });

  it("only the owner can confirm; anyone else gets 404 and nothing is written", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const hold = await createHold(owner.id, (await createConcert()).id, 1);
    await expect(confirmHold(other.id, hold.id, "k")).rejects.toMatchObject({ status: 404 });
    await expect(confirmHold(owner.id, "not-a-uuid", "k")).rejects.toMatchObject({ status: 404 });
    expect(await db().booking.count()).toBe(0);
  });

  it("refuses holds for a cancelled concert", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const hold = await createHold(user.id, concert.id, 1);
    await db().concert.update({ where: { id: concert.id }, data: { status: "CANCELLED" } });
    await expect(confirmHold(user.id, hold.id, "k")).rejects.toMatchObject({
      code: "CONCERT_CANCELLED",
    });
  });

  it("booking and idempotency record are atomic: a failure on the last insert undoes everything", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 5 });
    const hold = await createHold(user.id, concert.id, 2);

    await db().$executeRawUnsafe(`
      CREATE FUNCTION test_fail_idem() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'injected failure'; END; $$ LANGUAGE plpgsql`);
    await db().$executeRawUnsafe(`
      CREATE TRIGGER test_fail_idem BEFORE INSERT ON "IdempotencyRecord"
      FOR EACH ROW EXECUTE FUNCTION test_fail_idem()`);
    try {
      await expect(confirmHold(user.id, hold.id, "k")).rejects.toThrow(/injected failure/);
    } finally {
      await db().$executeRawUnsafe(`DROP TRIGGER test_fail_idem ON "IdempotencyRecord"`);
      await db().$executeRawUnsafe(`DROP FUNCTION test_fail_idem()`);
    }

    expect(await db().booking.count()).toBe(0);
    expect((await db().hold.findUniqueOrThrow({ where: { id: hold.id } })).status).toBe("ACTIVE");
    expect(await db().inventoryLedger.count({ where: { operation: "BOOKING_CONFIRMED" } })).toBe(0);
    expect((await expectInventoryConsistent(concert.id)).available).toBe(3);
    // And the retry with the same key then succeeds.
    expect((await confirmHold(user.id, hold.id, "k")).replayed).toBe(false);
  });
});

describe("concurrency", () => {
  beforeEach(() => warmPool(30));

  it("20 simultaneous retries with one key: one booking, every caller gets it", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const hold = await createHold(user.id, concert.id, 2);

    const results = await Promise.all(
      Array.from({ length: 20 }, () => confirmHold(user.id, hold.id, "retry-key")),
    );

    expect(new Set(results.map((r) => r.booking.id)).size).toBe(1);
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await db().booking.count()).toBe(1);
    expect(await db().idempotencyRecord.count()).toBe(1);
    await expectInventoryConsistent(concert.id);
  });

  it("10 simultaneous confirms with different keys: exactly one booking", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const hold = await createHold(user.id, concert.id, 2);

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => confirmHold(user.id, hold.id, `key-${i}`)),
    );

    const codes = results.map(codeOf);
    expect(codes.filter((c) => c === "OK")).toHaveLength(1);
    expect(codes.filter((c) => c === "HOLD_NOT_ACTIVE")).toHaveLength(9);
    expect(await db().booking.count()).toBe(1);
    await expectInventoryConsistent(concert.id);
  });

  it("one key used at once on holds of 10 different concerts: the unique index lets one through", async () => {
    const user = await createUser();
    const holds = [];
    for (let i = 0; i < 10; i++) {
      holds.push(await createHold(user.id, (await createConcert()).id, 1));
    }

    // Different concerts = different locks, so these really run in parallel.
    const results = await Promise.allSettled(
      holds.map((h) => confirmHold(user.id, h.id, "one-key")),
    );

    const codes = results.map(codeOf);
    expect(codes.filter((c) => c === "OK")).toHaveLength(1);
    expect(codes.filter((c) => c === "IDEMPOTENCY_KEY_REUSED")).toHaveLength(9);
    expect(await db().booking.count()).toBe(1);
    expect(await db().hold.count({ where: { status: "ACTIVE" } })).toBe(9);
  });

  it("confirm vs expiry: every hold ends confirmed or expired, never both", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 40 });
    const holds = [];
    for (let i = 0; i < 20; i++) holds.push(await createHold(user.id, concert.id, 2));
    // 0-4 clearly overdue, 5-9 clearly valid, 10-19 expire around the moment the race starts.
    for (let i = 0; i < 20; i++) {
      await setExpiry(holds[i].id, i < 5 ? -60_000 : i < 10 ? 3_600_000 : (i - 15) * 20 + 150);
    }

    const results = await Promise.allSettled([
      ...holds.map((h, i) => confirmHold(user.id, h.id, `k${i}`)),
      ...Array.from({ length: 6 }, () => sweepExpiredHolds()),
    ]);

    const confirms = results.slice(0, 20).map(codeOf);
    expect(results.slice(20).every((r) => r.status === "fulfilled")).toBe(true);
    for (let i = 0; i < 20; i++) {
      const { status } = await db().hold.findUniqueOrThrow({ where: { id: holds[i].id } });
      const booked = await db().booking.count({ where: { holdId: holds[i].id } });
      const expiredRows = await db().inventoryLedger.count({
        where: { holdId: holds[i].id, operation: "HOLD_EXPIRED" },
      });
      if (confirms[i] === "OK") {
        expect([status, booked, expiredRows]).toEqual(["CONFIRMED", 1, 0]);
      } else {
        expect(confirms[i]).toBe("HOLD_EXPIRED");
        expect([status, booked, expiredRows]).toEqual(["EXPIRED", 0, 1]);
      }
    }
    expect(confirms.slice(0, 5).every((c) => c === "HOLD_EXPIRED")).toBe(true);
    expect(confirms.slice(5, 10).every((c) => c === "OK")).toBe(true);
    await expectInventoryConsistent(concert.id);
  });
});

describe("routes", () => {
  it("confirm: 401 anonymous, 400 without key, 422 bad key, 201 then 200 replay", async () => {
    const user = await createUser();
    const hold = await createHold(user.id, (await createConcert()).id, 1);

    loginAs(null);
    expect((await confirmRoute(confirmRequest("k"), ctx(hold.id))).status).toBe(401);
    loginAs(user.id);
    expect((await confirmRoute(confirmRequest(), ctx(hold.id))).status).toBe(400);
    expect((await confirmRoute(confirmRequest("has space"), ctx(hold.id))).status).toBe(422);
    expect((await confirmRoute(confirmRequest("x".repeat(256)), ctx(hold.id))).status).toBe(422);

    const first = await confirmRoute(confirmRequest("route-key"), ctx(hold.id));
    expect(first.status).toBe(201);
    expect(first.headers.get("idempotent-replayed")).toBeNull();
    const retry = await confirmRoute(confirmRequest("route-key"), ctx(hold.id));
    expect(retry.status).toBe(200);
    expect(retry.headers.get("idempotent-replayed")).toBe("true");
    expect((await retry.json()).booking.id).toBe((await first.json()).booking.id);
  });

  it("bookings: users list and read only their own", async () => {
    const [me, other] = [await createUser(), await createUser()];
    const concert = await createConcert({ title: "My Show" });
    const mine = await confirmHold(me.id, (await createHold(me.id, concert.id, 1)).id, "a");
    const theirs = await confirmHold(other.id, (await createHold(other.id, concert.id, 1)).id, "b");

    loginAs(me.id);
    const list = await (await listBookingsRoute()).json();
    expect(list.bookings.map((b: { id: string }) => b.id)).toEqual([mine.booking.id]);
    expect(list.bookings[0].concert.title).toBe("My Show");
    expect((await getBookingRoute(new Request("http://t"), ctx(mine.booking.id))).status).toBe(200);
    expect((await getBookingRoute(new Request("http://t"), ctx(theirs.booking.id))).status).toBe(
      404,
    );
    loginAs(null);
    expect((await listBookingsRoute()).status).toBe(401);
  });
});
