import { requireCronSecret } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { sweepExpiredHolds } from "@/server/services/expiry";

const sweep = route(async (req: Request) => {
  requireCronSecret(req);
  return json(await sweepExpiredHolds());
});

// Vercel Cron calls GET with "Authorization: Bearer <CRON_SECRET>"; POST is for manual runs.
export const GET = sweep;
export const POST = sweep;
