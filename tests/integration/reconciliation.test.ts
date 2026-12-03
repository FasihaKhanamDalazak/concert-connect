import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as concertBookingsRoute } from "@/app/api/concerts/[id]/bookings/route";
import { GET as concertHoldsRoute } from "@/app/api/concerts/[id]/holds/route";
import { GET as reconciliationRoute } from "@/app/api/concerts/[id]/reconciliation/route";
import { GET as reconcileAllRoute } from "@/app/api/internal/reconcile/route";
import { cancelBooking, confirmHold } from "@/server/services/bookings";
import { updateConcert } from "@/server/services/concerts";
import { sweepExpiredHolds } from "@/server/services/expiry";
import { cancelHold, createHold } from "@/server/services/holds";
import { reconcileAll, reconcileConcert } from "@/server/services/reconciliation";
import { createConcert, createUser, db, resetDb, warmPool } from "../helpers/db";

const cron = vi.hoisted(() => ({ secret: "test-cron-secret-0123456789" }));
vi.mock("@/server/env", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/env")>();
  return { ...real, getEnv: () => ({ ...real.getEnv(), CRON_SECRET: cron.secret }) };
});
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));
const loginAs = (id: string | null) =>
  auth.mockResolvedValue(id ? { user: { id, role: "USER", name: "x", email: "x@t.l" } } : null);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const get = (headers: Record<string, string> = {}) => new Request("http://t/x", { headers });

async function makeOverdue(holdId: string) {
  await db().$executeRaw`
    UPDATE "Hold" SET "createdAt" = now() - interval '11 minutes',
                      "expiresAt" = now() - interval '1 minute'
    WHERE id = ${holdId}::uuid`;
}

const codes = (r: { discrepancies: { code: string }[] }) =>
  [...new Set(r.discrepancies.map((d) => d.code))].sort();

beforeEach(async () => {
  await resetDb();
  auth.mockReset();
});

/** A concert that has been through every inventory operation once. */
async function busyConcert() {
  const [a, b, c, d] = await Promise.all([1, 2, 3, 4].map(() => createUser()));
  const concert = await createConcert({ capacity: 20 });
  const active = await createHold(a.id, concert.id, 2);
  const toCancel = await createHold(b.id, concert.id, 3);
  const toExpire = await createHold(c.id, concert.id, 1);
  const toBook = await createHold(d.id, concert.id, 4);
  const toBook2 = await createHold(a.id, concert.id, 1);
  await cancelHold(toCancel.id, b.id);
  await makeOverdue(toExpire.id);
  await sweepExpiredHolds();
  const { booking } = await confirmHold(d.id, toBook.id, "k1");
  const { booking: booking2 } = await confirmHold(a.id, toBook2.id, "k2");
  await cancelBooking(booking2.id, a.id);
  return { concert, active, toCancel, toExpire, toBook, booking, booking2, users: { a, b, c, d } };
}

describe("reconciliation reports a healthy concert as ok", () => {
  it("after every kind of operation", async () => {
    const { concert } = await busyConcert();

    const report = await reconcileConcert(concert.id, concert.organizerId);

    expect(report).toEqual({
      concertId: concert.id,
      ok: true,
      figures: { capacity: 20, available: 14, active: 2, confirmed: 4, ledger: -6 },
      discrepancies: [],
    });
    expect(await reconcileAll()).toEqual({ ok: true, concertsChecked: 1, failing: [] });
  });

  it("an overdue hold nobody has released yet is not a discrepancy", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 5 });
    await makeOverdue((await createHold(user.id, concert.id, 2)).id);
    expect((await reconcileConcert(concert.id, concert.organizerId)).ok).toBe(true);
  });
});

describe("reconciliation detects tampering (data changed behind the services' back)", () => {
  type Busy = Awaited<ReturnType<typeof busyConcert>>;
  const cases: [string, (b: Busy) => Promise<unknown>, string[]][] = [
    [
      "availableTickets edited",
      (b) =>
        db()
          .$executeRaw`UPDATE "Concert" SET "availableTickets" = "availableTickets" + 1 WHERE id = ${b.concert.id}::uuid`,
      ["AVAILABLE_MISMATCH", "LEDGER_MISMATCH"],
    ],
    [
      "hold cancelled without releasing tickets or a ledger row",
      (b) =>
        db().$executeRaw`UPDATE "Hold" SET status = 'CANCELLED' WHERE id = ${b.active.id}::uuid`,
      ["AVAILABLE_MISMATCH", "HOLD_INCONSISTENT"],
    ],
    [
      "booking cancelled without releasing tickets or a ledger row",
      (b) =>
        db()
          .$executeRaw`UPDATE "Booking" SET status = 'CANCELLED' WHERE id = ${b.booking.id}::uuid`,
      ["AVAILABLE_MISMATCH", "BOOKING_INCONSISTENT"],
    ],
    [
      "stray ledger row: an active hold recorded as expired",
      (b) =>
        db().$executeRaw`
          INSERT INTO "InventoryLedger" ("concertId", "holdId", operation, quantity)
          VALUES (${b.concert.id}::uuid, ${b.active.id}::uuid, 'HOLD_EXPIRED', 2)`,
      ["HOLD_INCONSISTENT", "LEDGER_MISMATCH"],
    ],
    [
      "booked hold flipped back to ACTIVE (counted twice)",
      (b) => db().$executeRaw`UPDATE "Hold" SET status = 'ACTIVE' WHERE id = ${b.toBook.id}::uuid`,
      ["AVAILABLE_MISMATCH", "BOOKING_INCONSISTENT", "HOLD_INCONSISTENT"],
    ],
    [
      "expired hold revived without taking tickets",
      (b) =>
        db().$executeRaw`UPDATE "Hold" SET status = 'ACTIVE' WHERE id = ${b.toExpire.id}::uuid`,
      ["AVAILABLE_MISMATCH", "HOLD_INCONSISTENT"],
    ],
  ];

  it.each(cases)("%s", async (_name, tamper, expected) => {
    const busy = await busyConcert();
    const healthy = await createConcert(); // must not be reported
    await tamper(busy);

    const report = await reconcileConcert(busy.concert.id, busy.concert.organizerId);
    expect(report.ok).toBe(false);
    expect(codes(report)).toEqual(expected);

    const all = await reconcileAll();
    expect(all.ok).toBe(false);
    expect(all.concertsChecked).toBe(2);
    expect(all.failing.map((r) => r.concertId)).toEqual([busy.concert.id]);
    expect((await reconcileConcert(healthy.id, healthy.organizerId)).ok).toBe(true);
  });

  it("names the offending hold", async () => {
    const busy = await busyConcert();
    await db()
      .$executeRaw`UPDATE "Hold" SET status = 'CANCELLED' WHERE id = ${busy.active.id}::uuid`;
    const report = await reconcileConcert(busy.concert.id, busy.concert.organizerId);
    expect(report.discrepancies).toContainEqual(
      expect.objectContaining({ code: "HOLD_INCONSISTENT", id: busy.active.id }),
    );
  });
});

describe("concurrency", () => {
  beforeEach(() => warmPool(30));

  it("reconciling while 60 mixed operations run never reports a false discrepancy", async () => {
    const users = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    const concert = await createConcert({ capacity: 50 });
    const seeded = [];
    for (const u of users) seeded.push(await createHold(u.id, concert.id, 1));
    for (const h of seeded.slice(0, 5)) await makeOverdue(h.id);

    const writers = [
      ...users.slice(0, 10).map((u) => createHold(u.id, concert.id, 2)),
      ...seeded.slice(5, 10).map((h, i) => cancelHold(h.id, users[5 + i].id)),
      ...seeded.slice(10, 20).map((h, i) => confirmHold(users[10 + i].id, h.id, `k-${i}`)),
      ...Array.from({ length: 5 }, () => sweepExpiredHolds()),
    ];
    const readers = Array.from({ length: 30 }, () =>
      reconcileConcert(concert.id, concert.organizerId),
    );
    const [w, r] = await Promise.all([Promise.allSettled(writers), Promise.allSettled(readers)]);

    expect(w.filter((x) => x.status === "rejected")).toEqual([]);
    for (const x of r) {
      expect(x.status).toBe("fulfilled");
      if (x.status === "fulfilled") expect(x.value.discrepancies).toEqual([]);
    }
    const final = await reconcileConcert(concert.id, concert.organizerId);
    expect(final).toMatchObject({
      ok: true,
      figures: { active: 20, confirmed: 10, available: 20 },
    });
  });

  it("a concert cancelled mid-traffic still reconciles", async () => {
    const users = await Promise.all(Array.from({ length: 15 }, () => createUser()));
    const concert = await createConcert({ capacity: 10 });
    await Promise.allSettled([
      ...users.map((u) => createHold(u.id, concert.id, 1)),
      updateConcert(concert.id, concert.organizerId, { status: "CANCELLED" }),
    ]);
    expect(await reconcileConcert(concert.id, concert.organizerId)).toMatchObject({
      ok: true,
      figures: { active: 0, available: 10 },
    });
  });
});

describe("organizer views and access", () => {
  it("active holds: current ones only, buyers by id and name (no email)", async () => {
    const busy = await busyConcert();
    const overdue = await createHold(busy.users.b.id, busy.concert.id, 1);
    await makeOverdue(overdue.id);

    loginAs(busy.concert.organizerId);
    const res = await concertHoldsRoute(get(), ctx(busy.concert.id));
    expect(res.status).toBe(200);
    const { holds } = await res.json();
    expect(holds).toEqual([
      expect.objectContaining({
        id: busy.active.id,
        quantity: 2,
        user: { id: busy.users.a.id, name: busy.users.a.name },
      }),
    ]);
  });

  it("bookings: confirmed and cancelled, newest first", async () => {
    const busy = await busyConcert();
    loginAs(busy.concert.organizerId);
    const { bookings } = await (await concertBookingsRoute(get(), ctx(busy.concert.id))).json();
    expect(bookings.map((b: { id: string; status: string }) => [b.id, b.status])).toEqual([
      [busy.booking2.id, "CANCELLED"],
      [busy.booking.id, "CONFIRMED"],
    ]);
    expect(JSON.stringify(bookings)).not.toContain("email");
  });

  it.each([
    ["holds", concertHoldsRoute],
    ["bookings", concertBookingsRoute],
    ["reconciliation", reconciliationRoute],
  ] as const)(
    "%s: 401 anonymous, 403 for a user or another organizer, 404 unknown, 200 owner",
    async (_n, handler) => {
      const concert = await createConcert();
      const otherOrganizer = await createUser({ role: "ORGANIZER" });
      const user = await createUser();
      const call = () => handler(get(), ctx(concert.id));

      loginAs(null);
      expect((await call()).status).toBe(401);
      loginAs(user.id);
      expect((await call()).status).toBe(403);
      loginAs(otherOrganizer.id);
      expect((await call()).status).toBe(403);
      expect((await handler(get(), ctx(crypto.randomUUID()))).status).toBe(404);
      loginAs(concert.organizerId);
      expect((await call()).status).toBe(200);
    },
  );

  it("internal reconcile: needs the cron secret", async () => {
    await busyConcert();
    expect((await reconcileAllRoute(get())).status).toBe(401);
    expect((await reconcileAllRoute(get({ authorization: "Bearer wrong" }))).status).toBe(401);
    const res = await reconcileAllRoute(get({ authorization: `Bearer ${cron.secret}` }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, concertsChecked: 1, failing: [] });
  });
});
