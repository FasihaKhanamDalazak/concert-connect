import { afterEach, describe, expect, it, vi } from "vitest";

const saved = { ...process.env };

async function freshGetEnv() {
  vi.resetModules(); // getEnv caches its result, so load a fresh copy per test
  return (await import("@/server/env")).getEnv;
}

describe("getEnv", () => {
  afterEach(() => {
    process.env = { ...saved };
  });

  it("applies defaults for optional settings", async () => {
    const env = (await freshGetEnv())();
    expect(env.HOLD_DURATION_MINUTES).toBe(10);
    expect(env.MAX_TICKETS_PER_HOLD).toBe(6);
  });

  it("names every invalid variable in one error", async () => {
    delete process.env.DATABASE_URL;
    process.env.AUTH_SECRET = "too-short";
    const getEnv = await freshGetEnv();
    expect(() => getEnv()).toThrow(/DATABASE_URL[\s\S]*AUTH_SECRET/);
  });
});
