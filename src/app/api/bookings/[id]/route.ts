import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { getBooking } from "@/server/services/bookings";

export const GET = route(async (_req: Request, ctx: RouteContext<"/api/bookings/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return json({ booking: await getBooking(id, user.id) });
});
