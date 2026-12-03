import { readFile } from "node:fs/promises";
import path from "node:path";
import { notFound } from "@/server/errors";
import { route } from "@/server/http";

// Same-origin requests carry the session cookie, so "Try it out" runs as the logged-in user.
const init = `window.ui = SwaggerUIBundle({
  url: "/api/openapi.json",
  dom_id: "#swagger-ui",
  deepLinking: true,
  persistAuthorization: true,
  tryItOutEnabled: true,
});`;

// Allowlist: only these files can be served (no path traversal).
const files: Record<string, string> = {
  "swagger-ui.css": "text/css; charset=utf-8",
  "swagger-ui-bundle.js": "text/javascript; charset=utf-8",
};

export const GET = route(async (_req: Request, ctx: RouteContext<"/api/docs/[asset]">) => {
  const { asset } = await ctx.params;
  if (asset === "init.js") {
    return new Response(init, { headers: { "content-type": "text/javascript; charset=utf-8" } });
  }
  const type = files[asset];
  if (!type) throw notFound("Not found");
  const body = await readFile(path.join(process.cwd(), "node_modules", "swagger-ui-dist", asset));
  return new Response(body, {
    headers: { "content-type": type, "cache-control": "public, max-age=86400" },
  });
});
