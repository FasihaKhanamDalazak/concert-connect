import { createHash, timingSafeEqual } from "node:crypto";
import { auth } from "@/auth";
import { getDb } from "../db/client";
import { getEnv } from "../env";
import { forbidden, unauthorized } from "../errors";

export type CurrentUser = { id: string; role: "USER" | "ORGANIZER" };

/** The logged-in user if there is one, for public routes that show more to the owner. */
export async function optionalUser(): Promise<CurrentUser | null> {
  const session = await auth();
  return session?.user?.id ? { id: session.user.id, role: session.user.role } : null;
}

/** The logged-in user from the server session. Never trust a userId from the request. */
export async function requireUser(): Promise<CurrentUser> {
  const session = await auth();
  if (!session?.user?.id) throw unauthorized();
  return { id: session.user.id, role: session.user.role };
}

/**
 * Organizer-only actions re-read the role from the database: the role inside a JWT can be stale
 * for up to the session lifetime, and the account may no longer exist.
 */
export async function requireOrganizer(): Promise<CurrentUser> {
  const { id } = await requireUser();
  const user = await getDb().user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!user) throw unauthorized();
  if (user.role !== "ORGANIZER") throw forbidden("Organizer role required");
  return user;
}

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Internal (cron/ops) endpoints. Fails closed: with no CRON_SECRET configured, nobody gets in. */
export function requireCronSecret(req: Request): void {
  // Read the request first: that marks the route dynamic before the env check can run at build time.
  const given = req.headers.get("authorization") ?? "";
  const secret = getEnv().CRON_SECRET;
  // Hash both sides so the comparison is constant-time regardless of length.
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    throw unauthorized("Invalid cron secret");
  }
}
