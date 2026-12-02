import { optionalUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { getAvailability } from "@/server/services/concerts";

// Informational only: the hold transaction, not this number, decides whether tickets are granted.
export const GET = route(
  async (_req: Request, ctx: RouteContext<"/api/concerts/[id]/availability">) => {
    const { id } = await ctx.params;
    const viewer = await optionalUser();
    return json({ availability: await getAvailability(id, viewer?.id ?? null) });
  },
);
