import { requireUser } from "@/server/auth/guards";
import { json, parseBody, route } from "@/server/http";
import { createHold, CreateHoldInput } from "@/server/services/holds";

export const POST = route(async (req: Request, ctx: RouteContext<"/api/concerts/[id]/holds">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { quantity } = await parseBody(req, CreateHoldInput);
  return json({ hold: await createHold(user.id, id, quantity) }, 201);
});
