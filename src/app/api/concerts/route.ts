import { requireOrganizer } from "@/server/auth/guards";
import { json, parseBody, parseQuery, route } from "@/server/http";
import {
  createConcert,
  CreateConcertInput,
  listConcerts,
  ListConcertsQuery,
} from "@/server/services/concerts";

export const GET = route(async (req: Request) => {
  return json(await listConcerts(parseQuery(req, ListConcertsQuery)));
});

export const POST = route(async (req: Request) => {
  const organizer = await requireOrganizer();
  const input = await parseBody(req, CreateConcertInput);
  return json({ concert: await createConcert(organizer.id, input) }, 201);
});
