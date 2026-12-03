import { connection } from "next/server";
import { json, route } from "@/server/http";
import { buildSpec } from "@/server/openapi/spec";

export const GET = route(async () => {
  await connection(); // built per request: the spec includes runtime limits from the environment
  return json(buildSpec());
});
