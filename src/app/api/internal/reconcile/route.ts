import { requireCronSecret } from "@/server/auth/guards";
import { json, route } from "@/server/http";
import { reconcileAll } from "@/server/services/reconciliation";

export const GET = route(async (req: Request) => {
  requireCronSecret(req);
  return json(await reconcileAll());
});
