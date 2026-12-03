import { createServer, connect, type Socket } from "node:net";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as healthRoute } from "@/app/api/health/route";
import { PrismaClient } from "@/generated/prisma/client";
import { AppError } from "@/server/errors";
import { errorResponse, isDatabaseUnavailable, route } from "@/server/http";
import { createConcert, db, resetDb } from "../helpers/db";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const clientAt = (url: string, extra: { max?: number; connectionTimeoutMillis?: number } = {}) =>
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 1000, ...extra }),
  });
const CLOSED_PORT = "postgresql://slotsync:slotsync@127.0.0.1:5499/x";
// Non-routable: connection attempts hang (no refusal), like a database that stopped answering.
const BLACK_HOLE = "postgresql://slotsync:slotsync@10.255.255.1:5432/x";

const capture = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error("expected a failure");
};

/** Runs `fn` with the app's shared Prisma client swapped for `client`. */
async function withAppDb<T>(client: PrismaClient, fn: () => Promise<T>): Promise<T> {
  const g = globalThis as unknown as { prisma?: PrismaClient };
  const real = g.prisma;
  g.prisma = client;
  try {
    return await fn();
  } finally {
    g.prisma = real;
    await client.$disconnect();
  }
}

beforeEach(async () => {
  await resetDb();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("database unavailable → 503 with Retry-After", () => {
  it("classifies real unavailability errors, and only those", async () => {
    const down = clientAt(CLOSED_PORT);
    const unreachableModel = await capture(down.user.findFirst());
    const unreachableRaw = await capture(down.$queryRaw`SELECT 1`);
    const unreachableTx = await capture(down.$transaction(async (tx) => tx.$queryRaw`SELECT 1`));
    await down.$disconnect();

    // A pool of 1 held by a long transaction: a second transaction cannot start, a query cannot connect.
    const tiny = clientAt(process.env.DATABASE_URL!, { max: 1 });
    const busy = tiny.$transaction(async (tx) => tx.$queryRaw`SELECT pg_sleep(2)::text`, {
      timeout: 5000,
    });
    const txStart = await capture(
      tiny.$transaction(async (tx) => tx.$queryRaw`SELECT 1`, { maxWait: 200 }),
    );
    const poolTimeout = await capture(tiny.user.findFirst());
    await busy;
    await tiny.$disconnect();

    // A host that never answers: the new connection itself times out.
    const hole = clientAt(BLACK_HOLE, { connectionTimeoutMillis: 1000 });
    const connectTimeout = await capture(hole.$queryRaw`SELECT now()`);
    await hole.$disconnect().catch(() => {});

    // A real SQL error through the same raw-query path must stay a 500.
    const concert = await createConcert();
    const sqlError = await capture(
      db().$executeRaw`UPDATE "Concert" SET "availableTickets" = -1 WHERE id = ${concert.id}::uuid`,
    );

    for (const err of [
      unreachableModel,
      unreachableRaw,
      unreachableTx,
      txStart,
      poolTimeout,
      connectTimeout,
    ]) {
      expect(isDatabaseUnavailable(err), String(err)).toBe(true);
      const res = errorResponse(err);
      expect(res.status).toBe(503);
      expect(res.headers.get("retry-after")).toBe("5");
      expect((await res.json()).error.code).toBe("SERVICE_UNAVAILABLE");
    }
    expect(isDatabaseUnavailable(sqlError)).toBe(false);
    expect(errorResponse(sqlError).status).toBe(500);
    expect(isDatabaseUnavailable(new AppError(409, "CONFLICT", "x"))).toBe(false);
  }, 30_000);

  it("a route whose database is unreachable answers 503, not 500", async () => {
    const handler = route(async () => {
      await db().user.findFirst();
      return new Response("unreachable");
    });
    const res = await withAppDb(clientAt(CLOSED_PORT), () => handler());
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
  });
});

/** A TCP proxy to the test database that can be killed, like a database going away mid-flight. */
async function killableProxy() {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const upstream = connect(5434, "127.0.0.1");
    for (const s of [client, upstream]) {
      sockets.add(s);
      s.on("error", () => {});
      s.on("close", () => sockets.delete(s));
    }
    client.pipe(upstream).pipe(client);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  return {
    // "localhost" as in DATABASE_URL: it resolves to ::1 and 127.0.0.1, so a refusal surfaces as
    // a multi-address error with code ECONNREFUSED and no message (the live shape).
    url: `postgresql://slotsync:slotsync@localhost:${port}/slotsync_test`,
    kill: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        for (const s of sockets) s.destroy();
      }),
  };
}

describe("database goes away after the app connected", () => {
  it("dropped and refused connections are 503s, as in the live outage check", async () => {
    const proxy = await killableProxy();
    const client = clientAt(proxy.url, { max: 2 });
    await client.$queryRaw`SELECT 1`; // pool connected
    await proxy.kill();

    const errors = [];
    for (let i = 0; i < 4; i++) errors.push(await capture(client.$queryRaw`SELECT now()`));
    errors.push(await capture(client.concert.findMany()));
    await client.$disconnect().catch(() => {});

    const seen = errors.map((e) => (e as { code?: string }).code ?? (e as Error).message);
    expect(seen).toContain("ECONNREFUSED"); // the shape that slipped through as a 500
    for (const err of errors) {
      expect(isDatabaseUnavailable(err), `${(err as Error).constructor.name} ${String(err)}`).toBe(
        true,
      );
      expect(errorResponse(err).status).toBe(503);
    }
  });
});

describe("GET /api/health", () => {
  it("200 with the database clock when the database answers", async () => {
    const res = await healthRoute();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ status: "ok", database: "ok" });
    const [{ now }] = await db().$queryRaw<{ now: Date }[]>`SELECT now()`;
    expect(Math.abs(new Date(body.time).getTime() - now.getTime())).toBeLessThan(10_000);
  });

  it("503 when the database is unreachable", async () => {
    const res = await withAppDb(clientAt(CLOSED_PORT), () => healthRoute());
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("503 within about 3 s when the database hangs", async () => {
    // Time the route only: disconnecting afterwards waits for the hanging connect to give up.
    let elapsed = 0;
    const res = await withAppDb(
      clientAt(BLACK_HOLE, { connectionTimeoutMillis: 20_000 }),
      async () => {
        const started = Date.now();
        const r = await healthRoute();
        elapsed = Date.now() - started;
        return r;
      },
    );
    expect(res.status).toBe(503);
    expect(elapsed).toBeGreaterThanOrEqual(2_900);
    expect(elapsed).toBeLessThan(6_000);
  }, 40_000);
});

describe("environment checks", () => {
  const load = async () => (await import("@/server/env")).getEnv;

  it("production refuses to start without CRON_SECRET", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", undefined);
    const getEnv = await load();
    expect(() => getEnv()).toThrow(/CRON_SECRET is required in production/);
  });

  it("production with CRON_SECRET, and development without it, are fine", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", "a-long-enough-cron-secret");
    expect((await load())().CRON_SECRET).toBe("a-long-enough-cron-secret");

    vi.resetModules();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await load())().CRON_SECRET).toBeUndefined();
  });
});
