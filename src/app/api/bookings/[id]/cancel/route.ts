import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { cancelBooking } from "@/server/services/bookings";

export const POST = route(async (_req: Request, ctx: RouteContext<"/api/bookings/[id]/cancel">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return json({ booking: await cancelBooking(id, user.id) });
});
