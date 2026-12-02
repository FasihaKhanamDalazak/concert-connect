import { getDb } from "@/server/db/client";
import { notFound } from "@/server/errors";
import { requireUser } from "@/server/auth/guards";
import { json, route } from "@/server/http";

// The current user, from the session. Useful for checking login state (e.g. from Swagger UI).
export const GET = route(async () => {
  const { id } = await requireUser();
  const user = await getDb().user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });
  if (!user) throw notFound("User no longer exists");
  return json({ user });
});
