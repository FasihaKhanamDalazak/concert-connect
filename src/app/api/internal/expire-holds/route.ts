import { createHash, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/server/env";
import { unauthorized } from "@/server/errors";
import { json, route } from "@/server/http";
import { sweepExpiredHolds } from "@/server/services/expiry";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Fails closed: with no CRON_SECRET configured, nobody can call the sweeper. */
function requireCronSecret(req: Request) {
  const secret = getEnv().CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  // Hash both sides so the comparison is constant-time regardless of length.
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    throw unauthorized("Invalid cron secret");
  }
}

const sweep = route(async (req: Request) => {
  requireCronSecret(req);
  return json(await sweepExpiredHolds());
});

// Vercel Cron calls GET with "Authorization: Bearer <CRON_SECRET>"; POST is for manual runs.
export const GET = sweep;
export const POST = sweep;
