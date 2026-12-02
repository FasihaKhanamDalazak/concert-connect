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
    expect(allowed).toBe(5);

    // Every request was counted once: the atomic upsert lost no increments.
    const [row] = await db().rateLimit.findMany({ where: { key: "burst" } });
    expect(row.count).toBe(20);
  });
});
