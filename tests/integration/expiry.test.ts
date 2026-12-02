import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as availabilityRoute } from "@/app/api/concerts/[id]/availability/route";
import { GET as sweepGet, POST as sweepPost } from "@/app/api/internal/expire-holds/route";
import { AppError } from "@/server/errors";
import { updateConcert } from "@/server/services/concerts";
import { sweepExpiredHolds } from "@/server/services/expiry";
import { createHold, getHold } from "@/server/services/holds";
import { createConcert, createUser, db, resetDb, warmPool } from "../helpers/db";
import { expectInventoryConsistent } from "../helpers/inventory";

// Only CRON_SECRET is overridden; everything else comes from the real (test) environment.
const cron = vi.hoisted(() => ({ secret: "test-cron-secret-0123456789" as string | undefined }));
vi.mock("@/server/env", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/env")>();
  return { ...real, getEnv: () => ({ ...real.getEnv(), CRON_SECRET: cron.secret }) };
});
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));

const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

/** Moves a hold's clock back so it is overdue by the database clock (no waiting 10 minutes). */
async function makeOverdue(holdId: string) {
  await db().$executeRaw`
    UPDATE "Hold" SET "createdAt" = now() - interval '11 minutes',
                      "expiresAt" = now() - interval '1 minute'
    WHERE id = ${holdId}::uuid`;
}

const holdStatus = async (id: string) =>
  (await db().hold.findUniqueOrThrow({ where: { id } })).status;
const ledgerOps = async (concertId: string) =>
  (
    await db().inventoryLedger.findMany({
      where: { concertId },
      orderBy: { createdAt: "asc" },
    })
  ).map((l) => `${l.operation}:${l.quantity}`);

beforeEach(async () => {
  await resetDb();
  cron.secret = "test-cron-secret-0123456789";
  auth.mockReset();
  auth.mockResolvedValue(null);
});

describe("lazy expiry (inside the hold transaction)", () => {
  it("releases overdue holds before allocating, exactly once, with a ledger entry", async () => {
    const [a, b] = [await createUser(), await createUser()];
    const concert = await createConcert({ capacity: 2 });
    const old = await createHold(a.id, concert.id, 2);
    await makeOverdue(old.id);

    const fresh = await createHold(b.id, concert.id, 2);

    expect(fresh.userId).toBe(b.id);
    expect(await holdStatus(old.id)).toBe("EXPIRED");
    expect(await ledgerOps(concert.id)).toEqual([
      "HOLD_CREATED:-2",
      "HOLD_EXPIRED:2",
      "HOLD_CREATED:-2",
    ]);
    expect((await expectInventoryConsistent(concert.id)).available).toBe(0);
  });

  it("does not release a hold that has not expired yet", async () => {
    const [a, b] = [await createUser(), await createUser()];
    const concert = await createConcert({ capacity: 2 });
    const held = await createHold(a.id, concert.id, 2);

    await expect(createHold(b.id, concert.id, 1)).rejects.toMatchObject({
      code: "INSUFFICIENT_INVENTORY",
      details: { available: 0 },
    });
    expect(await holdStatus(held.id)).toBe("ACTIVE");
    await expectInventoryConsistent(concert.id);
  });

  it("a capacity change does not count overdue holds as reserved", async () => {
    const organizer = await createUser({ role: "ORGANIZER" });
    const concert = await createConcert({ capacity: 5, organizerId: organizer.id });
    const hold = await createHold((await createUser()).id, concert.id, 5);
    await makeOverdue(hold.id);

    const updated = await updateConcert(concert.id, organizer.id, { capacity: 2 });

    expect(updated).toMatchObject({ capacity: 2, availableTickets: 2 });
    expect(await holdStatus(hold.id)).toBe("EXPIRED");
    await expectInventoryConsistent(concert.id);
  });
});

describe("reads before anything has released the hold", () => {
  it("GET hold reports EXPIRED and availability counts the tickets as free", async () => {
    const user = await createUser();
    const concert = await createConcert({ capacity: 3 });
    const hold = await createHold(user.id, concert.id, 3);
    await makeOverdue(hold.id);

    expect((await getHold(hold.id, user.id)).status).toBe("EXPIRED");
    const res = await availabilityRoute(new Request("http://t"), ctx(concert.id));
    expect((await res.json()).availability.availableTickets).toBe(3);
    // Reads change nothing: the row is still ACTIVE until a writer or the sweeper releases it.
    expect(await holdStatus(hold.id)).toBe("ACTIVE");
  });
});

describe("sweeper", () => {
  it("releases overdue holds across concerts, leaves live holds alone, and is idempotent", async () => {
    const user = await createUser();
    const c1 = await createConcert({ capacity: 10 });
    const c2 = await createConcert({ capacity: 10 });
    const overdue = [
      await createHold(user.id, c1.id, 2),
      await createHold(user.id, c1.id, 3),
      await createHold(user.id, c2.id, 1),
    ];
    const live = await createHold(user.id, c2.id, 4);
    for (const h of overdue) await makeOverdue(h.id);

    expect(await sweepExpiredHolds()).toMatchObject({ concerts: 2, holds: 3, tickets: 6 });
    expect(await holdStatus(live.id)).toBe("ACTIVE");
    expect((await expectInventoryConsistent(c1.id)).available).toBe(10);
    expect((await expectInventoryConsistent(c2.id)).available).toBe(6);

    expect(await sweepExpiredHolds()).toMatchObject({ concerts: 0, holds: 0, tickets: 0 });
  });

  it("deletes stale rate-limit windows and keeps current ones", async () => {
    await db().$executeRaw`
      INSERT INTO "RateLimit" ("key", "windowStart", "count") VALUES
        ('old', now() - interval '2 days', 3), ('current', now(), 1)`;
    expect((await sweepExpiredHolds()).rateLimitRowsDeleted).toBe(1);
    expect((await db().rateLimit.findMany()).map((r) => r.key)).toEqual(["current"]);
  });
});

describe("concurrency", () => {
  beforeEach(() => warmPool(30));

  it("8 sweepers at once release each overdue hold exactly once", async () => {
    const user = await createUser();
    const concerts = [
      await createConcert({ capacity: 20 }),
      await createConcert({ capacity: 20 }),
      await createConcert({ capacity: 20 }),
    ];
    // Create every hold first, then backdate them: creating a hold lazily expires earlier
    // overdue holds of the same concert, which would leave nothing for the sweepers.
    const holds = [];
    for (const c of concerts)
      for (let i = 0; i < 4; i++) holds.push(await createHold(user.id, c.id, 2));
    for (const h of holds) await makeOverdue(h.id);
    const n = holds.length;

    const results = await Promise.all(Array.from({ length: 8 }, () => sweepExpiredHolds()));

    // Across all sweepers, every hold was released once, never twice.
    expect(results.reduce((s, r) => s + r.holds, 0)).toBe(n);
    expect(results.reduce((s, r) => s + r.tickets, 0)).toBe(n * 2);
    expect(await db().inventoryLedger.count({ where: { operation: "HOLD_EXPIRED" } })).toBe(n);
    for (const c of concerts) {
      expect((await expectInventoryConsistent(c.id)).available).toBe(20);
    }
  });

  it("sweepers racing new hold requests: tickets released once and handed out once", async () => {
    const concert = await createConcert({ capacity: 10 });
    const owner = await createUser();
    const old = [];
    for (let i = 0; i < 5; i++) old.push(await createHold(owner.id, concert.id, 2));
    for (const h of old) await makeOverdue(h.id); // sold out, every ticket in an overdue hold
    expect((await expectInventoryConsistent(concert.id)).available).toBe(0);
    const fans = await db().user.createManyAndReturn({
      data: Array.from({ length: 20 }, (_, i) => ({
        name: `Fan ${i}`,
        email: `racer${i}@test.local`,
        passwordHash: "x",
      })),
      select: { id: true },
    });

    const outcomes = await Promise.allSettled([
      ...Array.from({ length: 4 }, () => sweepExpiredHolds()),
      ...fans.map((f) => createHold(f.id, concert.id, 1)),
    ]);

    const holdOutcomes = outcomes.slice(4);
    const ok = holdOutcomes.filter((o) => o.status === "fulfilled").length;
    const failures = holdOutcomes.filter((o) => o.status === "rejected");
    expect(outcomes.slice(0, 4).every((o) => o.status === "fulfilled")).toBe(true);
    expect(
      failures.every(
        (f) => f.reason instanceof AppError && f.reason.code === "INSUFFICIENT_INVENTORY",
      ),
    ).toBe(true);
    // All 10 released tickets went to fans, whether a sweeper or a request released them.
    expect(ok).toBe(10);
    expect(await db().inventoryLedger.count({ where: { operation: "HOLD_EXPIRED" } })).toBe(5);
    expect((await expectInventoryConsistent(concert.id)).available).toBe(0);
  });
});

describe("sweeper endpoint", () => {
  const call = (handler: typeof sweepPost, authorization?: string) =>
    handler(
      new Request("http://t/api/internal/expire-holds", {
        method: "POST",
        headers: authorization ? { authorization } : {},
      }),
    );

  it("requires the exact bearer secret", async () => {
    expect((await call(sweepPost)).status).toBe(401);
    expect((await call(sweepPost, "Bearer wrong-secret-000000000")).status).toBe(401);
    expect((await call(sweepPost, "test-cron-secret-0123456789")).status).toBe(401);
    const res = await call(sweepGet, "Bearer test-cron-secret-0123456789");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ concerts: 0, holds: 0 });
  });

  it("fails closed when CRON_SECRET is not configured", async () => {
    cron.secret = undefined;
    expect((await call(sweepPost, "Bearer ")).status).toBe(401);
    expect((await call(sweepPost, "Bearer undefined")).status).toBe(401);
  });
});
