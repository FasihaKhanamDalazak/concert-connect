import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { getHold } from "@/server/services/holds";

export const GET = route(async (_req: Request, ctx: RouteContext<"/api/holds/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return json({ hold: await getHold(id, user.id) });
});
