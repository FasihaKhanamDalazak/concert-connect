import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Role } from "@/generated/prisma/client";
import { getDb } from "../db/client";
import { consumeRateLimit } from "./rate-limit";

export const LOGIN_LIMIT = 10;
export const LOGIN_WINDOW_SECONDS = 15 * 60;

const LoginInput = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(1).max(200),
});

// Compared against when the email is unknown, so a missing account costs the same bcrypt time
// as a wrong password and response timing does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync("slotsync-timing-equaliser", 12);

export type SessionUser = { id: string; name: string; email: string; role: Role };

/** Returns the user for valid credentials, or null. Never says which part was wrong. */
export async function verifyCredentials(raw: unknown, ip: string): Promise<SessionUser | null> {
  try {
    await consumeRateLimit(`login:${ip}`, LOGIN_LIMIT, LOGIN_WINDOW_SECONDS);
  } catch {
    return null; // shortcut: Auth.js reports any rejection as CredentialsSignin, so 429 is not distinguishable to the client
  }

  const parsed = LoginInput.safeParse(raw);
  if (!parsed.success) return null;

  const user = await getDb().user.findUnique({ where: { email: parsed.data.email } });
  const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) return null;

  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
