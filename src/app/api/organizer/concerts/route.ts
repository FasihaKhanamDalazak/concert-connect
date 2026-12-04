import { requireOrganizer } from "@/server/auth/guards";
import { json, parseQuery, route } from "@/server/http";
import { listOrganizerConcerts, OrganizerConcertsQuery } from "@/server/services/concerts";

export const GET = route(async (req: Request) => {
  const organizer = await requireOrganizer();
  return json(await listOrganizerConcerts(organizer.id, parseQuery(req, OrganizerConcertsQuery)));
});
