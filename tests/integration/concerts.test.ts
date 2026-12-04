import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as list, POST as create } from "@/app/api/concerts/route";
import { GET as detail, PATCH as update } from "@/app/api/concerts/[id]/route";
import { GET as availability } from "@/app/api/concerts/[id]/availability/route";
import { GET as mine } from "@/app/api/organizer/concerts/route";
import { createConcert, createUser, db, resetDb } from "../helpers/db";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));

type Who = { id: string; role: "USER" | "ORGANIZER" } | null;
const loginAs = (who: Who) =>
  auth.mockResolvedValue(who ? { user: { ...who, name: "x", email: "x@test.local" } } : null);

const BASE = "http://test.local/api/concerts";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const send = (method: string, body: unknown) =>
  new Request(BASE, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000);
const validBody = {
  title: "Night Lights",
  artistName: "The Echoes",
  venueName: "Arena One",
  city: "Lisbon",
  startsAt: inDays(30).toISOString(),
  capacity: 100,
};

/** Waits until exactly `n` sessions in the test database are blocked on a row lock. */
async function waitForLockWaiters(n: number) {
  for (let i = 0; i < 200; i++) {
    const [{ waiting }] = await db().$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (waiting === n) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for ${n} lock waiter(s)`);
}

let organizer: { id: string; role: "ORGANIZER" };

beforeEach(async () => {
  await resetDb();
  auth.mockReset();
  organizer = { id: (await createUser({ role: "ORGANIZER" })).id, role: "ORGANIZER" };
});

describe("POST /api/concerts", () => {
  it("lets an organizer create a concert with all tickets available", async () => {
    loginAs(organizer);
    const res = await create(send("POST", validBody));
    expect(res.status).toBe(201);
    const { concert } = await res.json();
    expect(concert).toMatchObject({
      title: "Night Lights",
      capacity: 100,
      availableTickets: 100,
      status: "PUBLISHED",
      organizerId: organizer.id,
    });
  });

  it("rejects logged-out callers with 401 and plain users with 403", async () => {
    loginAs(null);
    expect((await create(send("POST", validBody))).status).toBe(401);
    const user = await createUser();
    loginAs({ id: user.id, role: "USER" });
    expect((await create(send("POST", validBody))).status).toBe(403);
    expect(await db().concert.count()).toBe(0);
  });

  it.each([
    ["a start time in the past", { startsAt: inDays(-1).toISOString() }],
    ["zero capacity", { capacity: 0 }],
    ["a fractional capacity", { capacity: 2.5 }],
    ["a non-https image URL", { imageUrl: "http://example.com/a.jpg" }],
    ["an image path outside /images", { imageUrl: "/api/me" }],
    ["an image path that climbs out of /images", { imageUrl: "/images/../a.jpg" }],
    ["a blank title", { title: "  " }],
    ["creating a concert already cancelled", { status: "CANCELLED" }],
  ])("rejects %s with 422", async (_label, override) => {
    loginAs(organizer);
    const res = await create(send("POST", { ...validBody, ...override }));
    expect(res.status).toBe(422);
  });

  it("accepts a path to one of the app's own images", async () => {
    loginAs(organizer);
    const res = await create(send("POST", { ...validBody, imageUrl: "/images/show-jazz.webp" }));
    expect(res.status).toBe(201);
    expect((await res.json()).concert.imageUrl).toBe("/images/show-jazz.webp");
  });

  it("ignores organizerId and availableTickets sent by the client", async () => {
    loginAs(organizer);
    const other = await createUser({ role: "ORGANIZER" });
    const res = await create(
      send("POST", { ...validBody, organizerId: other.id, availableTickets: 1 }),
    );
    const { concert } = await res.json();
    expect(concert.organizerId).toBe(organizer.id);
    expect(concert.availableTickets).toBe(100);
  });
});

describe("GET /api/concerts", () => {
  it("lists only upcoming published concerts, soonest first", async () => {
    const later = await createConcert({ title: "Later", startsAt: inDays(20) });
    const sooner = await createConcert({ title: "Sooner", startsAt: inDays(10) });
    await createConcert({ title: "Draft", status: "DRAFT" });
    await createConcert({ title: "Cancelled", status: "CANCELLED" });
    await createConcert({ title: "Past", startsAt: inDays(-1) });

    const body = await (await list(new Request(BASE))).json();
    expect(body.concerts.map((c: { id: string }) => c.id)).toEqual([sooner.id, later.id]);
    expect(body.total).toBe(2);
  });

  it("filters by city case-insensitively and paginates", async () => {
    for (let i = 0; i < 3; i++) await createConcert({ city: "Lisbon", startsAt: inDays(i + 1) });
    await createConcert({ city: "Porto" });

    const body = await (await list(new Request(`${BASE}?city=lisbon&page=2&pageSize=2`))).json();
    expect(body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(body.concerts).toHaveLength(1);
  });

  it("rejects an oversized pageSize with 422", async () => {
    expect((await list(new Request(`${BASE}?pageSize=500`))).status).toBe(422);
  });
});

describe("GET /api/organizer/concerts", () => {
  const MINE = "http://test.local/api/organizer/concerts";

  it("lists all of the organizer's own concerts, any status, latest show first", async () => {
    const own = { organizerId: organizer.id };
    const past = await createConcert({ ...own, startsAt: inDays(-5) });
    const draft = await createConcert({ ...own, status: "DRAFT", startsAt: inDays(5) });
    const cancelled = await createConcert({ ...own, status: "CANCELLED", startsAt: inDays(1) });
    const published = await createConcert({ ...own, startsAt: inDays(10) });
    await createConcert(); // another organizer's

    loginAs(organizer);
    const res = await mine(new Request(MINE));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.concerts.map((c: { id: string }) => c.id)).toEqual([
      published.id,
      draft.id,
      cancelled.id,
      past.id,
    ]);
    expect(body).toMatchObject({ page: 1, pageSize: 20, total: 4 });
  });

  it("paginates", async () => {
    for (let i = 0; i < 3; i++) {
      await createConcert({ organizerId: organizer.id, startsAt: inDays(i + 1) });
    }
    loginAs(organizer);
    const body = await (await mine(new Request(`${MINE}?page=2&pageSize=2`))).json();
    expect(body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(body.concerts).toHaveLength(1);
  });

  it("rejects logged-out callers with 401, plain users with 403 and a bad page with 422", async () => {
    loginAs(null);
    expect((await mine(new Request(MINE))).status).toBe(401);
    const user = await createUser();
    loginAs({ id: user.id, role: "USER" });
    expect((await mine(new Request(MINE))).status).toBe(403);
    loginAs(organizer);
    expect((await mine(new Request(`${MINE}?page=0`))).status).toBe(422);
  });

  it("re-reads the role: a stale ORGANIZER session for a plain user gets 403", async () => {
    const user = await createUser();
    loginAs({ id: user.id, role: "ORGANIZER" });
    expect((await mine(new Request(MINE))).status).toBe(403);
  });
});

describe("GET /api/concerts/{id}", () => {
  it("shows a published concert to anyone", async () => {
    const c = await createConcert();
    loginAs(null);
    expect((await detail(new Request(BASE), ctx(c.id))).status).toBe(200);
  });

  it("shows a draft only to its organizer", async () => {
    const c = await createConcert({ organizerId: organizer.id, status: "DRAFT" });
    loginAs(null);
    expect((await detail(new Request(BASE), ctx(c.id))).status).toBe(404);
    const stranger = await createUser({ role: "ORGANIZER" });
    loginAs({ id: stranger.id, role: "ORGANIZER" });
    expect((await detail(new Request(BASE), ctx(c.id))).status).toBe(404);
    loginAs(organizer);
    expect((await detail(new Request(BASE), ctx(c.id))).status).toBe(200);
  });

  it("returns 404 for unknown and malformed ids", async () => {
    loginAs(null);
    const unknown = "11111111-1111-4111-8111-111111111111";
    expect((await detail(new Request(BASE), ctx(unknown))).status).toBe(404);
    expect((await detail(new Request(BASE), ctx("not-a-uuid"))).status).toBe(404);
  });
});

describe("PATCH /api/concerts/{id}", () => {
  it("lets the owner update fields", async () => {
    const c = await createConcert({ organizerId: organizer.id });
    loginAs(organizer);
    const res = await update(send("PATCH", { title: "Renamed" }), ctx(c.id));
    expect(res.status).toBe(200);
    expect((await res.json()).concert.title).toBe("Renamed");
  });

  it("forbids other organizers and plain users", async () => {
    const c = await createConcert({ organizerId: organizer.id });
    const other = await createUser({ role: "ORGANIZER" });
    loginAs({ id: other.id, role: "ORGANIZER" });
    expect((await update(send("PATCH", { title: "Mine now" }), ctx(c.id))).status).toBe(403);
    const user = await createUser();
    loginAs({ id: user.id, role: "USER" });
    expect((await update(send("PATCH", { title: "Mine now" }), ctx(c.id))).status).toBe(403);
    const after = await db().concert.findUniqueOrThrow({ where: { id: c.id } });
    expect(after.title).toBe(c.title);
  });

  it("moves availableTickets with capacity, keeping reserved tickets reserved", async () => {
    // 10 seats, 6 already held or booked.
    const c = await createConcert({ organizerId: organizer.id, capacity: 10, availableTickets: 4 });
    loginAs(organizer);

    const grown = await (await update(send("PATCH", { capacity: 15 }), ctx(c.id))).json();
    expect(grown.concert).toMatchObject({ capacity: 15, availableTickets: 9 });

    const res = await update(send("PATCH", { capacity: 5 }), ctx(c.id));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("CAPACITY_BELOW_RESERVED");

    const exact = await (await update(send("PATCH", { capacity: 6 }), ctx(c.id))).json();
    expect(exact.concert).toMatchObject({ capacity: 6, availableTickets: 0 });
  });

  it("never loses a reservation that commits while a capacity change is in flight", async () => {
    // 10 seats, 6 already reserved.
    const c = await createConcert({ organizerId: organizer.id, capacity: 10, availableTickets: 4 });
    loginAs(organizer);

    // Deterministic interleaving: hold the concert row lock, queue a reservation behind it,
    // then start the capacity change, then release. Without FOR UPDATE the change reads the
    // stale count and overwrites the reservation; with it, the change waits and sees it.
    let release!: () => void;
    let locked!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const isLocked = new Promise<void>((r) => (locked = r));
    const blocker = db().$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Concert" WHERE id = ${c.id}::uuid FOR UPDATE`;
        locked();
        await gate;
      },
      { timeout: 20_000 },
    );
    await isLocked;

    // The same conditional decrement the hold engine uses (commit 16).
    // .then() starts it now: Prisma queries are lazy until awaited.
    const reservation = db()
      .$executeRaw`UPDATE "Concert" SET "availableTickets" = "availableTickets" - 1
        WHERE id = ${c.id}::uuid AND "availableTickets" >= 1`.then((rows) => rows);
    await waitForLockWaiters(1);

    const patch = update(send("PATCH", { capacity: 20 }), ctx(c.id));
    await waitForLockWaiters(2);

    release();
    await blocker;
    expect(await reservation).toBe(1);
    expect((await patch).status).toBe(200);

    const after = await db().concert.findUniqueOrThrow({ where: { id: c.id } });
    expect(after).toMatchObject({ capacity: 20, availableTickets: 13 }); // 7 reserved
  });

  it("refuses to edit a cancelled concert", async () => {
    const c = await createConcert({ organizerId: organizer.id, status: "CANCELLED" });
    loginAs(organizer);
    const res = await update(send("PATCH", { title: "Back on" }), ctx(c.id));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("CONCERT_CANCELLED");
  });

  it("rejects an empty update with 422 and an unknown concert with 404", async () => {
    const c = await createConcert({ organizerId: organizer.id });
    loginAs(organizer);
    expect((await update(send("PATCH", {}), ctx(c.id))).status).toBe(422);
    const unknown = "11111111-1111-4111-8111-111111111111";
    expect((await update(send("PATCH", { title: "x" }), ctx(unknown))).status).toBe(404);
  });
});

describe("GET /api/concerts/{id}/availability", () => {
  it("reports capacity and available tickets", async () => {
    const c = await createConcert({ capacity: 50, availableTickets: 42 });
    loginAs(null);
    const res = await availability(new Request(BASE), ctx(c.id));
    expect(res.status).toBe(200);
    expect((await res.json()).availability).toMatchObject({
      concertId: c.id,
      capacity: 50,
      availableTickets: 42,
      status: "PUBLISHED",
    });
  });

  it("hides drafts from non-owners", async () => {
    const c = await createConcert({ organizerId: organizer.id, status: "DRAFT" });
    loginAs(null);
    expect((await availability(new Request(BASE), ctx(c.id))).status).toBe(404);
  });
});
