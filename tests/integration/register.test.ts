import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/auth/register/route";
import { db, resetDb } from "../helpers/db";

let ipSeq = 0;
// Each test gets its own client IP so the per-IP limit does not leak between cases.
const freshIp = () => `198.51.100.${++ipSeq}`;

function register(body: unknown, ip = freshIp()) {
  return POST(
    new Request("http://test.local/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    }),
  );
}

const valid = { name: "Ann Lee", email: "ann@example.com", password: "correct horse" };

beforeEach(resetDb);

describe("POST /api/auth/register", () => {
  it("creates a USER, stores a bcrypt hash, and never returns it", async () => {
    const res = await register(valid);
    expect(res.status).toBe(201);
    const { user } = await res.json();
    expect(user).toMatchObject({ name: "Ann Lee", email: "ann@example.com", role: "USER" });
    expect(user.passwordHash).toBeUndefined();

    const stored = await db().user.findUniqueOrThrow({ where: { email: "ann@example.com" } });
    expect(stored.passwordHash).not.toBe(valid.password);
    expect(await bcrypt.compare(valid.password, stored.passwordHash)).toBe(true);
  });

  it("can create an ORGANIZER", async () => {
    const res = await register({ ...valid, role: "ORGANIZER" });
    expect((await res.json()).user.role).toBe("ORGANIZER");
  });

  it("normalises email case and rejects a duplicate in a different case with 409", async () => {
    expect((await register({ ...valid, email: "Ann@Example.COM" })).status).toBe(201);
    const res = await register({ ...valid, email: "ANN@example.com" });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("EMAIL_TAKEN");
  });

  it("creates exactly one account when the same email registers twice at once", async () => {
    const responses = await Promise.all([register(valid), register(valid)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await db().user.count()).toBe(1);
  });

  it.each([
    ["a short password", { ...valid, password: "short" }],
    ["a password over 72 bytes", { ...valid, password: "é".repeat(37) }],
    ["an invalid email", { ...valid, email: "not-an-email" }],
    ["a blank name", { ...valid, name: "   " }],
    ["an unknown role", { ...valid, role: "ADMIN" }],
  ])("rejects %s with 422", async (_label, body) => {
    const res = await register(body);
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
    expect(await db().user.count()).toBe(0);
  });

  it("rate-limits by IP: the 6th attempt in the window gets 429", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      const res = await register({ ...valid, email: `u${i}@example.com` }, ip);
      expect(res.status).toBe(201);
    }
    const res = await register({ ...valid, email: "u5@example.com" }, ip);
    expect(res.status).toBe(429);
    expect(await db().user.count()).toBe(5);

    // Another IP is unaffected.
    expect((await register({ ...valid, email: "other@example.com" })).status).toBe(201);
  });
});
