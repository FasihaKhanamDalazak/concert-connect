import { optionalUser, requireOrganizer } from "@/server/auth/guards";
import { json, parseBody, route } from "@/server/http";
import { getConcert, updateConcert, UpdateConcertInput } from "@/server/services/concerts";

export const GET = route(async (_req: Request, ctx: RouteContext<"/api/concerts/[id]">) => {
  const { id } = await ctx.params;
  const viewer = await optionalUser();
  return json({ concert: await getConcert(id, viewer?.id ?? null) });
});

export const PATCH = route(async (req: Request, ctx: RouteContext<"/api/concerts/[id]">) => {
  const organizer = await requireOrganizer();
  const { id } = await ctx.params;
  const patch = await parseBody(req, UpdateConcertInput);
  return json({ concert: await updateConcert(id, organizer.id, patch) });
});
