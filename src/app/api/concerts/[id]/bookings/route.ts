import { requireOrganizer } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { listConcertBookings } from "@/server/services/concerts";

// Organizer view: every booking for the concert.
export const GET = route(
  async (_req: Request, ctx: RouteContext<"/api/concerts/[id]/bookings">) => {
    const organizer = await requireOrganizer();
    const { id } = await ctx.params;
    return json({ bookings: await listConcertBookings(id, organizer.id) });
  },
);
