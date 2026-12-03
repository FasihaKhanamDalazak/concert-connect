import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { cancelHold } from "@/server/services/holds";

export const POST = route(async (_req: Request, ctx: RouteContext<"/api/holds/[id]/cancel">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return json({ hold: await cancelHold(id, user.id) });
});
