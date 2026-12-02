import { beforeEach, describe, expect, it } from "vitest";
import { consumeRateLimit } from "@/server/services/rate-limit";
import { db, resetDb } from "../helpers/db";

beforeEach(resetDb);

describe("consumeRateLimit", () => {
  it("allows up to the limit, then rejects with 429", async () => {
    for (let i = 0; i < 3; i++) await consumeRateLimit("k", 3, 60);
    await expect(consumeRateLimit("k", 3, 60)).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
    });
  });

  it("counts keys independently", async () => {
    await consumeRateLimit("a", 1, 60);
    await expect(consumeRateLimit("b", 1, 60)).resolves.toBeUndefined();
  });

  it("admits exactly `limit` requests when 20 arrive at the same time", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => consumeRateLimit("burst", 5, 60)),
    );
    const allowed = results.filter((r) => r.status === "fulfilled").length;

    // Every request was counted once: the atomic upsert lost no increments. The burst can
    // straddle a window boundary (windows follow the database clock), so check per window.
    const windows = await db().rateLimit.findMany({ where: { key: "burst" } });
    expect(windows.reduce((sum, w) => sum + w.count, 0)).toBe(20);
    expect(allowed).toBe(windows.reduce((sum, w) => sum + Math.min(w.count, 5), 0));
  });
});
