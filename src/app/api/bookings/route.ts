import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { listBookings } from "@/server/services/bookings";

export const GET = route(async () => {
  const user = await requireUser();
  return json({ bookings: await listBookings(user.id) });
});
