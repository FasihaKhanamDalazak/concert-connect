import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { confirmHold, parseIdempotencyKey } from "@/server/services/bookings";

// 201 for a new booking; 200 with Idempotent-Replayed: true when a retry returns the original.
export const POST = route(async (req: Request, ctx: RouteContext<"/api/holds/[id]/confirm">) => {
  const user = await requireUser();
  const key = parseIdempotencyKey(req);
  const { id } = await ctx.params;
  const { booking, replayed } = await confirmHold(user.id, id, key);
  const res = json({ booking }, replayed ? 200 : 201);
  if (replayed) res.headers.set("Idempotent-Replayed", "true");
  return res;
});
