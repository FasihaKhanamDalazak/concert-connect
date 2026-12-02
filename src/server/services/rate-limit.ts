import { getDb } from "../db/client";
import { rateLimited } from "../errors";

/**
 * Fixed-window rate limit kept in PostgreSQL, so all app instances share one count.
 * A single atomic upsert both increments and returns the count: no read-then-write race.
 * The window boundary comes from the database clock.
 *
 * shortcut: one DB write per limited request and old windows are never deleted;
 * fine for low-traffic auth endpoints, move to Redis if hot paths ever need limiting.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<void> {
  const [row] = await getDb().$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count")
    VALUES (
      ${key},
      to_timestamp(floor(extract(epoch FROM now()) / ${windowSeconds}) * ${windowSeconds}),
      1
    )
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimit"."count" + 1
    RETURNING "count"`;

  if (row.count > limit) {
    throw rateLimited("Too many requests, please try again later");
  }
}

/**
 * Best-effort client IP. On Vercel, x-forwarded-for is set by the platform.
 * shortcut: elsewhere the header can be spoofed; put the app behind a trusted proxy before relying on it.
 */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
