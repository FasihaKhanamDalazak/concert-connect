import { requireOrganizer } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { reconcileConcert } from "@/server/services/reconciliation";

export const GET = route(
  async (_req: Request, ctx: RouteContext<"/api/concerts/[id]/reconciliation">) => {
    const organizer = await requireOrganizer();
    const { id } = await ctx.params;
    return json({ reconciliation: await reconcileConcert(id, organizer.id) });
  },
);
