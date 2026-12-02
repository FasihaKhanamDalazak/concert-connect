import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";
import { LOGIN_LIMIT, verifyCredentials } from "@/server/services/auth";
import { createUser, resetDb } from "../helpers/db";

const PASSWORD = "correct horse";
let ipSeq = 0;
const freshIp = () => `203.0.113.${++ipSeq}`;

async function seedUser() {
  return createUser({
    email: "ann@example.com",
    passwordHash: await bcrypt.hash(PASSWORD, 4), // low cost keeps the test fast
  });
}

beforeEach(resetDb);

describe("verifyCredentials", () => {
  it("returns the session user for the right password, without the hash", async () => {
    const user = await seedUser();
    const result = await verifyCredentials(
      { email: "ann@example.com", password: PASSWORD },
      freshIp(),
    );
    expect(result).toEqual({ id: user.id, name: user.name, email: user.email, role: "USER" });
    expect(result).not.toHaveProperty("passwordHash");
  });

  it("treats the email case-insensitively", async () => {
    await seedUser();
    const result = await verifyCredentials(
      { email: "ANN@Example.com", password: PASSWORD },
      freshIp(),
    );
    expect(result?.email).toBe("ann@example.com");
  });

  it.each([
    ["a wrong password", { email: "ann@example.com", password: "wrong" }],
    ["an unknown email", { email: "nobody@example.com", password: PASSWORD }],
    ["a missing password", { email: "ann@example.com" }],
    ["a malformed email", { email: "nope", password: PASSWORD }],
  ])("returns null for %s", async (_label, credentials) => {
    await seedUser();
    expect(await verifyCredentials(credentials, freshIp())).toBeNull();
  });

  it("stops accepting even correct passwords after the per-IP limit", async () => {
    await seedUser();
    const ip = freshIp();
    for (let i = 0; i < LOGIN_LIMIT; i++) {
      await verifyCredentials({ email: "ann@example.com", password: "wrong" }, ip);
    }
    expect(
      await verifyCredentials({ email: "ann@example.com", password: PASSWORD }, ip),
    ).toBeNull();
    // A different IP is unaffected.
    expect(
      await verifyCredentials({ email: "ann@example.com", password: PASSWORD }, freshIp()),
    ).not.toBeNull();
  });
});
