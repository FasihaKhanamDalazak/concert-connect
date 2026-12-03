import { requireOrganizer, requireUser } from "@/server/auth/guards";
import { json, parseBody, route } from "@/server/http";
import { listActiveHolds } from "@/server/services/concerts";
import { createHold, CreateHoldInput } from "@/server/services/holds";

export const POST = route(async (req: Request, ctx: RouteContext<"/api/concerts/[id]/holds">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { quantity } = await parseBody(req, CreateHoldInput);
  return json({ hold: await createHold(user.id, id, quantity) }, 201);
});

// Organizer view: the concert's active holds.
export const GET = route(async (_req: Request, ctx: RouteContext<"/api/concerts/[id]/holds">) => {
  const organizer = await requireOrganizer();
  const { id } = await ctx.params;
  return json({ holds: await listActiveHolds(id, organizer.id) });
});
