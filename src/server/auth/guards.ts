import { auth } from "@/auth";
import { getDb } from "../db/client";
import { forbidden, unauthorized } from "../errors";

export type CurrentUser = { id: string; role: "USER" | "ORGANIZER" };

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
