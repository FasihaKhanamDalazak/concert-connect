import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getMe } from "@/app/api/me/route";
import { requireOrganizer, requireUser } from "@/server/auth/guards";
import { createUser, db, resetDb } from "../helpers/db";

// Only the cookie-reading session lookup is faked; the database checks are real.
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));

function loginAs(user: { id: string; role: string } | null) {
  auth.mockResolvedValue(user ? { user: { ...user, name: "x", email: "x@test.local" } } : null);
}

beforeEach(async () => {
  await resetDb();
  auth.mockReset();
});

describe("requireUser", () => {
  it("rejects a request without a session with 401", async () => {
    loginAs(null);
    await expect(requireUser()).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
  });

  it("returns the identity from the session", async () => {
    const user = await createUser();
    loginAs({ id: user.id, role: "USER" });
    await expect(requireUser()).resolves.toEqual({ id: user.id, role: "USER" });
  });
});

describe("requireOrganizer", () => {
  it("rejects a USER with 403", async () => {
    const user = await createUser();
    loginAs({ id: user.id, role: "USER" });
    await expect(requireOrganizer()).rejects.toMatchObject({ status: 403 });
  });

  it("allows an ORGANIZER", async () => {
    const org = await createUser({ role: "ORGANIZER" });
    loginAs({ id: org.id, role: "ORGANIZER" });
    await expect(requireOrganizer()).resolves.toEqual({ id: org.id, role: "ORGANIZER" });
  });

  it("trusts the database over a stale token role", async () => {
    const user = await createUser({ role: "ORGANIZER" });
    loginAs({ id: user.id, role: "ORGANIZER" });
    await db().user.update({ where: { id: user.id }, data: { role: "USER" } });
    await expect(requireOrganizer()).rejects.toMatchObject({ status: 403 });
  });

  it("rejects a session whose user no longer exists with 401", async () => {
    loginAs({ id: "00000000-0000-0000-0000-000000000000", role: "ORGANIZER" });
    await expect(requireOrganizer()).rejects.toMatchObject({ status: 401 });
  });
});

describe("GET /api/me", () => {
  it("returns 401 when logged out", async () => {
    loginAs(null);
    const res = await getMe();
    expect(res.status).toBe(401);
  });

  it("returns the current user without the password hash", async () => {
    const user = await createUser({ name: "Ann" });
    loginAs({ id: user.id, role: "USER" });
    const res = await getMe();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user).toMatchObject({ id: user.id, name: "Ann", role: "USER" });
    expect(body.user.passwordHash).toBeUndefined();
  });
});
