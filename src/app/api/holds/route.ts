import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { listUserHolds } from "@/server/services/holds";

export const GET = route(async () => {
  const user = await requireUser();
  return json({ holds: await listUserHolds(user.id) });
});
