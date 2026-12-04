import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postHold } from "@/app/api/concerts/[id]/holds/route";
import { GET as getHoldRoute } from "@/app/api/holds/[id]/route";
import { GET as listHoldsRoute } from "@/app/api/holds/route";
import { AppError } from "@/server/errors";
import { createHold } from "@/server/services/holds";
import { createConcert, createUser, db, resetDb, warmPool } from "../helpers/db";
import { expectInventoryConsistent } from "../helpers/inventory";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));
const loginAs = (id: string | null) =>
  auth.mockResolvedValue(id ? { user: { id, role: "USER", name: "x", email: "x@t.l" } } : null);

const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const holdRequest = (body: unknown) =>
  new Request("http://test.local/api/concerts/x/holds", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function createUsers(n: number) {
  return db().user.createManyAndReturn({
    data: Array.from({ length: n }, (_, i) => ({
      name: `Fan ${i}`,
      email: `fan${i}-${Date.now()}@test.local`,
      passwordHash: "x",
    })),
    select: { id: true },
  });
}

/** Runs all attempts at once and sorts the outcomes into successes and AppError codes. */
async function race(attempts: (() => Promise<unknown>)[]) {
  const results = await Promise.allSettled(attempts.map((a) => a()));
  const codes = results.map((r) =>
    r.status === "fulfilled"
      ? "OK"
      : r.reason instanceof AppError
        ? r.reason.code
        : `UNEXPECTED: ${String(r.reason)}`,
  );
  return { results, codes, ok: codes.filter((c) => c === "OK").length };
}

/** Peak number of sessions blocked on a lock while `work` runs: proof the race was real. */
async function peakLockWaiters<T>(work: Promise<T>): Promise<{ result: T; peak: number }> {
  let peak = 0;
  let done = false;
  const sampler = (async () => {
    while (!done) {
      const [{ n }] = await db().$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      peak = Math.max(peak, n);
    }
  })();
  const result = await work;
  done = true;
  await sampler;
  return { result, peak };
}

beforeEach(async () => {
  await resetDb();
  auth.mockReset();
});

describe("createHold", () => {
  it("reserves tickets: decrements inventory, records the hold and the ledger entry", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 10 });

    const hold = await createHold(user.id, concert.id, 3);

    expect(hold).toMatchObject({ userId: user.id, concertId: concert.id, quantity: 3 });
    expect(hold.status).toBe("ACTIVE");
    const ledger = await db().inventoryLedger.findMany({ where: { concertId: concert.id } });
    expect(ledger).toMatchObject([{ holdId: hold.id, operation: "HOLD_CREATED", quantity: -3 }]);
    const inv = await expectInventoryConsistent(concert.id);
    expect(inv.available).toBe(7);
  });

  it("sets expiresAt from the database clock, HOLD_DURATION_MINUTES ahead", async () => {
    const user = await createUser();
    const concert = await createConcert();
    const hold = await createHold(user.id, concert.id, 1);
    const [{ minutes }] = await db().$queryRaw<{ minutes: number }[]>`
      SELECT EXTRACT(EPOCH FROM ("expiresAt" - "createdAt"))::int / 60 AS minutes
      FROM "Hold" WHERE id = ${hold.id}::uuid`;
    expect(minutes).toBe(2);
  });

  it("rejects a request larger than what is left with 409 and changes nothing", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 3 });
    await expect(createHold(user.id, concert.id, 4)).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_INVENTORY",
    });
    expect(await db().hold.count()).toBe(0);
    expect(await db().inventoryLedger.count()).toBe(0);
    expect((await expectInventoryConsistent(concert.id)).available).toBe(3);
  });

  it("lets one order take every ticket left (no per-order cap)", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 50 });
    const hold = await createHold(user.id, concert.id, 50);
    expect(hold.quantity).toBe(50);
    expect((await expectInventoryConsistent(concert.id)).available).toBe(0);
  });

  it("refuses drafts (404), cancelled (409) and already-started concerts (409)", async () => {
    const user = await createUser();
    const draft = await createConcert({ status: "DRAFT" });
    const cancelled = await createConcert({ status: "CANCELLED" });
    const started = await createConcert({ startsAt: new Date(Date.now() - 60_000) });
    await expect(createHold(user.id, draft.id, 1)).rejects.toMatchObject({ status: 404 });
    await expect(createHold(user.id, cancelled.id, 1)).rejects.toMatchObject({
      code: "CONCERT_CANCELLED",
    });
    await expect(createHold(user.id, started.id, 1)).rejects.toMatchObject({
      code: "CONCERT_UNAVAILABLE",
    });
    expect(await db().hold.count()).toBe(0);
  });

  it("rolls back the decrement when a later step of the transaction fails", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 5 });

    // Make the ledger insert (the last step) fail, from the test database only.
    await db().$executeRawUnsafe(`
      CREATE FUNCTION test_fail_ledger() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'injected failure'; END; $$ LANGUAGE plpgsql`);
    await db().$executeRawUnsafe(`
      CREATE TRIGGER test_fail_ledger BEFORE INSERT ON "InventoryLedger"
      FOR EACH ROW EXECUTE FUNCTION test_fail_ledger()`);
    try {
      await expect(createHold(user.id, concert.id, 2)).rejects.toThrow(/injected failure/);
    } finally {
      await db().$executeRawUnsafe(`DROP TRIGGER test_fail_ledger ON "InventoryLedger"`);
      await db().$executeRawUnsafe(`DROP FUNCTION test_fail_ledger()`);
    }

    // The decrement and the hold insert happened before the failure; both must be undone.
    expect(await db().hold.count()).toBe(0);
    expect((await expectInventoryConsistent(concert.id)).available).toBe(5);
  });
});

describe("concurrency (real simultaneous transactions)", () => {
  // Measure lock contention, not connection setup: open the pool's connections first.
  beforeEach(() => warmPool(30));

  it("last seat: 100 users at once, exactly one gets it, 99 fail cleanly", async () => {
    const users = await createUsers(100);
    const concert = await createConcert({ capacity: 1 });

    const { result, peak } = await peakLockWaiters(
      race(users.map((u) => () => createHold(u.id, concert.id, 1))),
    );

    expect(result.ok).toBe(1);
    expect(result.codes.filter((c) => c === "INSUFFICIENT_INVENTORY")).toHaveLength(99);
    expect(await db().hold.count({ where: { concertId: concert.id } })).toBe(1);
    expect(await db().inventoryLedger.count({ where: { concertId: concert.id } })).toBe(1);
    expect((await expectInventoryConsistent(concert.id)).available).toBe(0);
    // Many transactions really were queued on the row lock at the same time.
    expect(peak).toBeGreaterThan(1);
  });

  it("100 users requesting 1-3 tickets for 50 seats: no overselling, books balance", async () => {
    const users = await createUsers(100);
    const concert = await createConcert({ capacity: 50 });
    const wanted = users.map((_, i) => (i % 3) + 1);

    const { results, codes, ok } = await race(
      users.map((u, i) => () => createHold(u.id, concert.id, wanted[i])),
    );

    // Every outcome is either a hold or a clean "not enough tickets".
    expect(codes.every((c) => c === "OK" || c === "INSUFFICIENT_INVENTORY")).toBe(true);
    const granted = results.reduce(
      (sum, r, i) => sum + (r.status === "fulfilled" ? wanted[i] : 0),
      0,
    );
    const inv = await expectInventoryConsistent(concert.id);
    expect(inv.active).toBe(granted);
    expect(granted).toBeLessThanOrEqual(50);
    expect(await db().hold.count()).toBe(ok);
    // Nobody was turned away while their request would still have fit.
    expect(inv.available).toBeLessThan(Math.min(...wanted.filter((_, i) => codes[i] !== "OK")));
  });
});

describe("hold routes", () => {
  it("POST requires login (401) and validates the body (422)", async () => {
    const concert = await createConcert();
    loginAs(null);
    expect((await postHold(holdRequest({ quantity: 1 }), ctx(concert.id))).status).toBe(401);
    const user = await createUser();
    loginAs(user.id);
    expect((await postHold(holdRequest({ quantity: 0 }), ctx(concert.id))).status).toBe(422);
    expect((await postHold(holdRequest({ quantity: 1.5 }), ctx(concert.id))).status).toBe(422);
  });

  it("POST creates a hold for the session user, ignoring any userId in the body", async () => {
    const concert = await createConcert();
    const me = await createUser();
    const someoneElse = await createUser();
    loginAs(me.id);
    const res = await postHold(
      holdRequest({ quantity: 2, userId: someoneElse.id }),
      ctx(concert.id),
    );
    expect(res.status).toBe(201);
    expect((await res.json()).hold).toMatchObject({ userId: me.id, quantity: 2 });
  });

  it("POST returns 409 with details when tickets run out", async () => {
    const concert = await createConcert({ capacity: 1 });
    loginAs((await createUser()).id);
    const res = await postHold(holdRequest({ quantity: 2 }), ctx(concert.id));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatchObject({
      code: "INSUFFICIENT_INVENTORY",
      details: { requested: 2, available: 1 },
    });
  });

  it("GET shows a hold only to its owner; others get 404", async () => {
    const owner = await createUser();
    const other = await createUser();
    const hold = await createHold(owner.id, (await createConcert()).id, 1);

    loginAs(owner.id);
    expect((await getHoldRoute(new Request("http://t"), ctx(hold.id))).status).toBe(200);
    loginAs(other.id);
    expect((await getHoldRoute(new Request("http://t"), ctx(hold.id))).status).toBe(404);
    loginAs(null);
    expect((await getHoldRoute(new Request("http://t"), ctx(hold.id))).status).toBe(401);
  });
});

describe("GET /api/holds", () => {
  it("lists only the caller's holds that still count, never someone else's or overdue ones", async () => {
    const me = await createUser();
    const other = await createUser();
    const concert = await createConcert({ capacity: 20 });
    const mine = await createHold(me.id, concert.id, 2);
    const overdue = await createHold(me.id, concert.id, 1);
    await createHold(other.id, concert.id, 3);
    await db()
      .$executeRaw`UPDATE "Hold" SET "createdAt" = now() - interval '3 minutes', "expiresAt" = now() - interval '1 second' WHERE id = ${overdue.id}::uuid`;

    loginAs(me.id);
    const res = await listHoldsRoute();
    expect(res.status).toBe(200);
    const { holds } = await res.json();
    expect(holds.map((h: { id: string }) => h.id)).toEqual([mine.id]);
    expect(holds[0].concert.id).toBe(concert.id);

    loginAs(null);
    expect((await listHoldsRoute()).status).toBe(401);
  });
});
