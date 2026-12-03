import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as cancelBookingRoute } from "@/app/api/bookings/[id]/cancel/route";
import { POST as cancelHoldRoute } from "@/app/api/holds/[id]/cancel/route";
import { AppError } from "@/server/errors";
import { cancelBooking, confirmHold } from "@/server/services/bookings";
import { updateConcert } from "@/server/services/concerts";
import { sweepExpiredHolds } from "@/server/services/expiry";
import { cancelHold, createHold } from "@/server/services/holds";
import { createConcert, createUser, db, resetDb, warmPool } from "../helpers/db";
import { expectInventoryConsistent } from "../helpers/inventory";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));
const loginAs = (id: string | null) =>
  auth.mockResolvedValue(id ? { user: { id, role: "USER", name: "x", email: "x@t.l" } } : null);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const post = () => new Request("http://t/x", { method: "POST" });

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

const ledgerOf = async (concertId: string) =>
  (await db().inventoryLedger.findMany({ where: { concertId }, orderBy: { sequence: "asc" } })).map(
    (l) => `${l.operation}:${l.quantity}`,
  );

beforeEach(async () => {
  await resetDb();
  auth.mockReset();
});

describe("cancelHold", () => {
  it("gives the tickets back and records HOLD_CANCELLED", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    const hold = await createHold(user.id, concert.id, 4);

    const cancelled = await cancelHold(hold.id, user.id);

    expect(cancelled).toMatchObject({ id: hold.id, status: "CANCELLED", quantity: 4 });
    expect(await ledgerOf(concert.id)).toEqual(["HOLD_CREATED:-4", "HOLD_CANCELLED:4"]);
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 10, active: 0 });
  });

  it("a second cancel is 409 HOLD_NOT_ACTIVE and releases nothing", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    const hold = await createHold(user.id, concert.id, 2);
    await cancelHold(hold.id, user.id);

    await expect(cancelHold(hold.id, user.id)).rejects.toMatchObject({
      status: 409,
      code: "HOLD_NOT_ACTIVE",
      details: { status: "CANCELLED" },
    });
    expect(await ledgerOf(concert.id)).toEqual(["HOLD_CREATED:-2", "HOLD_CANCELLED:2"]);
    await expectInventoryConsistent(concert.id);
  });

  it("a confirmed hold cannot be cancelled (cancel the booking instead)", async () => {
    const user = await createUser();
    const hold = await createHold(user.id, (await createConcert()).id, 1);
    await confirmHold(user.id, hold.id, "k");
    await expect(cancelHold(hold.id, user.id)).rejects.toMatchObject({
      code: "HOLD_NOT_ACTIVE",
      details: { status: "CONFIRMED" },
    });
  });

  it("an overdue hold is 409 HOLD_EXPIRED, recorded as expired, tickets back once", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 5 });
    const hold = await createHold(user.id, concert.id, 3);
    await setExpiry(hold.id, -60_000);

    await expect(cancelHold(hold.id, user.id)).rejects.toMatchObject({ code: "HOLD_EXPIRED" });

    // The expiry committed even though the call failed.
    expect(await ledgerOf(concert.id)).toEqual(["HOLD_CREATED:-3", "HOLD_EXPIRED:3"]);
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 5 });
  });

  it("only the owner can cancel; anyone else gets 404 and nothing changes", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const concert = await createConcert({ capacity: 5 });
    const hold = await createHold(owner.id, concert.id, 2);

    await expect(cancelHold(hold.id, other.id)).rejects.toMatchObject({ status: 404 });
    await expect(cancelHold("not-a-uuid", owner.id)).rejects.toMatchObject({ status: 404 });
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 3, active: 2 });
  });
});

describe("cancelBooking", () => {
  it("gives the tickets back, records BOOKING_CANCELLED, keeps the hold as history", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    const hold = await createHold(user.id, concert.id, 3);
    const { booking } = await confirmHold(user.id, hold.id, "k");

    const cancelled = await cancelBooking(booking.id, user.id);

    expect(cancelled).toMatchObject({ id: booking.id, status: "CANCELLED", quantity: 3 });
    expect(cancelled.concert.id).toBe(concert.id);
    expect((await db().hold.findUniqueOrThrow({ where: { id: hold.id } })).status).toBe(
      "CONFIRMED",
    );
    expect(await ledgerOf(concert.id)).toEqual([
      "HOLD_CREATED:-3",
      "BOOKING_CONFIRMED:0",
      "BOOKING_CANCELLED:3",
    ]);
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({
      available: 10,
      confirmed: 0,
    });
  });

  it("a second cancel is 409 BOOKING_ALREADY_CANCELLED and releases nothing", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    const { booking } = await confirmHold(
      user.id,
      (await createHold(user.id, concert.id, 2)).id,
      "k",
    );
    await cancelBooking(booking.id, user.id);

    await expect(cancelBooking(booking.id, user.id)).rejects.toMatchObject({
      status: 409,
      code: "BOOKING_ALREADY_CANCELLED",
    });
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 10 });
  });

  it("only the owner can cancel; anyone else gets 404", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const concert = await createConcert({ capacity: 5 });
    const { booking } = await confirmHold(
      owner.id,
      (await createHold(owner.id, concert.id, 2)).id,
      "k",
    );

    await expect(cancelBooking(booking.id, other.id)).rejects.toMatchObject({ status: 404 });
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ confirmed: 2 });
  });

  it("refuses once the concert has started", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 5 });
    const { booking } = await confirmHold(
      user.id,
      (await createHold(user.id, concert.id, 2)).id,
      "k",
    );
    await db().concert.update({
      where: { id: concert.id },
      data: { startsAt: new Date(Date.now() - 60_000) },
    });

    await expect(cancelBooking(booking.id, user.id)).rejects.toMatchObject({
      code: "CONCERT_UNAVAILABLE",
    });
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ confirmed: 2 });
  });
});

describe("cancelling a concert", () => {
  it("releases active holds (overdue ones as expired) and leaves bookings alone", async () => {
    const [a, b, c] = [await createUser(), await createUser(), await createUser()];
    const concert = await createConcert({ capacity: 10 });
    const active = await createHold(a.id, concert.id, 2);
    const overdue = await createHold(b.id, concert.id, 3);
    const { booking } = await confirmHold(c.id, (await createHold(c.id, concert.id, 1)).id, "k");
    await setExpiry(overdue.id, -60_000);

    const updated = await updateConcert(concert.id, concert.organizerId, { status: "CANCELLED" });

    expect(updated.status).toBe("CANCELLED");
    const statuses = await db().hold.findMany({ select: { id: true, status: true } });
    expect(Object.fromEntries(statuses.map((h) => [h.id, h.status]))).toMatchObject({
      [active.id]: "CANCELLED",
      [overdue.id]: "EXPIRED",
    });
    expect((await db().booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe(
      "CONFIRMED",
    );
    const inv = await expectInventoryConsistent(concert.id);
    expect(inv).toMatchObject({ available: 9, active: 0, confirmed: 1 });
    expect(updated.availableTickets).toBe(9);
  });

  it("capacity change and cancellation in one PATCH stay consistent", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });
    await createHold(user.id, concert.id, 4);

    const updated = await updateConcert(concert.id, concert.organizerId, {
      capacity: 6,
      status: "CANCELLED",
    });

    expect(updated).toMatchObject({ capacity: 6, availableTickets: 6 });
    await expectInventoryConsistent(concert.id);
  });
});

describe("concurrency", () => {
  beforeEach(() => warmPool(30));

  it("20 simultaneous cancels of one hold: tickets released exactly once", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 5 });
    const hold = await createHold(user.id, concert.id, 3);

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => cancelHold(hold.id, user.id)),
    );

    const codes = results.map(codeOf);
    expect(codes.filter((c) => c === "OK")).toHaveLength(1);
    expect(codes.filter((c) => c === "HOLD_NOT_ACTIVE")).toHaveLength(19);
    expect(await ledgerOf(concert.id)).toEqual(["HOLD_CREATED:-3", "HOLD_CANCELLED:3"]);
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 5 });
  });

  it("20 simultaneous cancels of one booking: tickets released exactly once", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 5 });
    const { booking } = await confirmHold(
      user.id,
      (await createHold(user.id, concert.id, 2)).id,
      "k",
    );

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => cancelBooking(booking.id, user.id)),
    );

    const codes = results.map(codeOf);
    expect(codes.filter((c) => c === "OK")).toHaveLength(1);
    expect(codes.filter((c) => c === "BOOKING_ALREADY_CANCELLED")).toHaveLength(19);
    expect(await db().inventoryLedger.count({ where: { operation: "BOOKING_CANCELLED" } })).toBe(1);
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 5 });
  });

  it("cancel vs confirm on the same hold: exactly one wins, never both", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 40 });
    const holds = [];
    for (let i = 0; i < 20; i++) holds.push(await createHold(user.id, concert.id, 2));

    const results = await Promise.allSettled(
      holds.flatMap((h, i) => [cancelHold(h.id, user.id), confirmHold(user.id, h.id, `k-${i}`)]),
    );

    for (let i = 0; i < holds.length; i++) {
      const [cancel, confirm] = [codeOf(results[2 * i]), codeOf(results[2 * i + 1])];
      // One side succeeds; the loser sees the hold in the winner's state.
      expect([cancel, confirm].sort()).toEqual(["HOLD_NOT_ACTIVE", "OK"]);
    }
    const statuses = await db().hold.groupBy({ by: ["status"], _count: true });
    const count = (s: string) => statuses.find((x) => x.status === s)?._count ?? 0;
    expect(count("CANCELLED") + count("CONFIRMED")).toBe(20);
    expect(await db().booking.count()).toBe(count("CONFIRMED"));
    const inv = await expectInventoryConsistent(concert.id);
    expect(inv.confirmed).toBe(2 * count("CONFIRMED"));
  });

  it("cancel vs expiry: every hold is released exactly once, as cancelled or expired", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 20 });
    const holds = [];
    for (let i = 0; i < 20; i++) holds.push(await createHold(user.id, concert.id, 1));
    // 0-4 overdue, 5-9 valid, 10-19 expiring right as the race fires.
    for (let i = 0; i < 20; i++) {
      await setExpiry(holds[i].id, i < 5 ? -60_000 : i < 10 ? 600_000 : (i - 15) * 20 + 150);
    }

    const results = await Promise.allSettled([
      ...holds.map((h) => cancelHold(h.id, user.id)),
      ...Array.from({ length: 6 }, () => sweepExpiredHolds()),
    ]);

    const codes = results.slice(0, 20).map(codeOf);
    for (let i = 0; i < 5; i++) expect(codes[i]).toBe("HOLD_EXPIRED");
    for (let i = 5; i < 10; i++) expect(codes[i]).toBe("OK");
    for (const c of codes.slice(10)) expect(["OK", "HOLD_EXPIRED"]).toContain(c);
    expect(results.slice(20).every((r) => r.status === "fulfilled")).toBe(true);

    const released = await db().inventoryLedger.groupBy({
      by: ["holdId"],
      where: { operation: { in: ["HOLD_CANCELLED", "HOLD_EXPIRED"] } },
      _count: true,
    });
    expect(released).toHaveLength(20);
    expect(released.every((r) => r._count === 1)).toBe(true);
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 20, active: 0 });
  });

  it("cancels racing new hold requests on a sold-out concert never oversell", async () => {
    const holders = await Promise.all(Array.from({ length: 5 }, () => createUser()));
    const buyers = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    const concert = await createConcert({ capacity: 5 });
    const holds = [];
    for (const u of holders) holds.push(await createHold(u.id, concert.id, 1));

    const results = await Promise.allSettled([
      ...holds.map((h, i) => cancelHold(h.id, holders[i].id)),
      ...buyers.map((u) => createHold(u.id, concert.id, 1)),
    ]);

    expect(results.slice(0, 5).every((r) => r.status === "fulfilled")).toBe(true);
    const buys = results.slice(5).map(codeOf);
    expect(buys.every((c) => c === "OK" || c === "INSUFFICIENT_INVENTORY")).toBe(true);
    const inv = await expectInventoryConsistent(concert.id);
    expect(inv.active).toBe(buys.filter((c) => c === "OK").length);
    expect(inv.active).toBeLessThanOrEqual(5);
  });

  it("cancelling a concert while holds are requested leaves no active hold behind", async () => {
    const buyers = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    const concert = await createConcert({ capacity: 10 });

    const results = await Promise.allSettled([
      ...buyers.map((u) => createHold(u.id, concert.id, 1)),
      updateConcert(concert.id, concert.organizerId, { status: "CANCELLED" }),
    ]);

    expect(results[20].status).toBe("fulfilled");
    const buys = results.slice(0, 20).map(codeOf);
    expect(
      buys.every((c) => ["OK", "INSUFFICIENT_INVENTORY", "CONCERT_CANCELLED"].includes(c)),
    ).toBe(true);
    expect(await expectInventoryConsistent(concert.id)).toMatchObject({ available: 10, active: 0 });
  });
});

describe("routes", () => {
  it("hold cancel: 401 anonymous, 404 for someone else, 200 for the owner", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const hold = await createHold(owner.id, (await createConcert()).id, 1);

    loginAs(null);
    expect((await cancelHoldRoute(post(), ctx(hold.id))).status).toBe(401);
    loginAs(other.id);
    expect((await cancelHoldRoute(post(), ctx(hold.id))).status).toBe(404);
    loginAs(owner.id);
    const res = await cancelHoldRoute(post(), ctx(hold.id));
    expect(res.status).toBe(200);
    expect((await res.json()).hold).toMatchObject({ id: hold.id, status: "CANCELLED" });
    expect((await cancelHoldRoute(post(), ctx(hold.id))).status).toBe(409);
  });

  it("booking cancel: 401 anonymous, 404 for someone else, 200 then 409 for the owner", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const hold = await createHold(owner.id, (await createConcert()).id, 1);
    const { booking } = await confirmHold(owner.id, hold.id, "k");

    loginAs(null);
    expect((await cancelBookingRoute(post(), ctx(booking.id))).status).toBe(401);
    loginAs(other.id);
    expect((await cancelBookingRoute(post(), ctx(booking.id))).status).toBe(404);
    loginAs(owner.id);
    const res = await cancelBookingRoute(post(), ctx(booking.id));
    expect(res.status).toBe(200);
    expect((await res.json()).booking).toMatchObject({ id: booking.id, status: "CANCELLED" });
    const again = await cancelBookingRoute(post(), ctx(booking.id));
    expect(again.status).toBe(409);
    expect((await again.json()).error.code).toBe("BOOKING_ALREADY_CANCELLED");
  });
});
