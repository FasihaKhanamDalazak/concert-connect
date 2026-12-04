import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as cancelBookingRoute } from "@/app/api/bookings/[id]/cancel/route";
import { GET as getBookingRoute } from "@/app/api/bookings/[id]/route";
import { GET as listBookingsRoute } from "@/app/api/bookings/route";
import { GET as availabilityRoute } from "@/app/api/concerts/[id]/availability/route";
import { GET as concertBookingsRoute } from "@/app/api/concerts/[id]/bookings/route";
import * as concertHolds from "@/app/api/concerts/[id]/holds/route";
import { GET as reconciliationRoute } from "@/app/api/concerts/[id]/reconciliation/route";
import * as concertRoute from "@/app/api/concerts/[id]/route";
import * as concertsRoute from "@/app/api/concerts/route";
import { GET as docsAssetRoute } from "@/app/api/docs/[asset]/route";
import { GET as docsRoute } from "@/app/api/docs/route";
import { POST as cancelHoldRoute } from "@/app/api/holds/[id]/cancel/route";
import { POST as confirmRoute } from "@/app/api/holds/[id]/confirm/route";
import { GET as getHoldRoute } from "@/app/api/holds/[id]/route";
import { GET as listHoldsRoute } from "@/app/api/holds/route";
import * as sweepRoute from "@/app/api/internal/expire-holds/route";
import { GET as reconcileAllRoute } from "@/app/api/internal/reconcile/route";
import { GET as healthRoute } from "@/app/api/health/route";
import { GET as meRoute } from "@/app/api/me/route";
import { GET as organizerConcertsRoute } from "@/app/api/organizer/concerts/route";
import { GET as specRoute } from "@/app/api/openapi.json/route";
import { examples } from "@/server/openapi/examples";
import { ErrorBody, responses } from "@/server/openapi/schemas";
import { buildSpec, operations, type Operation } from "@/server/openapi/spec";
import { resetDb } from "../helpers/db";

const cron = vi.hoisted(() => ({ secret: "test-cron-secret-0123456789" }));
vi.mock("@/server/env", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/env")>();
  return { ...real, getEnv: () => ({ ...real.getEnv(), CRON_SECRET: cron.secret }) };
});
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));
const loginAs = (id: string | null) =>
  auth.mockResolvedValue(id ? { user: { id, role: "USER", name: "x", email: "x@t.l" } } : null);
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) }) as never;
const req = (method: string, body?: unknown, headers: Record<string, string> = {}, query = "") =>
  new Request(`http://t/x${query}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const API_DIR = path.join(process.cwd(), "src", "app", "api");
// The docs themselves, and the Auth.js catch-all (its useful sub-paths are documented by name).
const NOT_IN_SPEC = [
  "/api/docs",
  "/api/docs/{asset}",
  "/api/openapi.json",
  "/api/auth/{...nextauth}",
];

function routeFiles(dir = API_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? routeFiles(path.join(dir, e.name))
      : e.name === "route.ts"
        ? [path.join(dir, e.name)]
        : [],
  );
}

/** "GET /api/concerts/{id}" for every exported handler in every route file. */
function implementedRoutes(): string[] {
  return routeFiles().flatMap((file) => {
    const urlPath =
      "/api/" +
      path
        .relative(API_DIR, path.dirname(file))
        .split(path.sep)
        .map((seg) => seg.replace(/^\[(.+)\]$/, "{$1}"))
        .join("/");
    if (NOT_IN_SPEC.includes(urlPath)) return [];
    const src = readFileSync(file, "utf8");
    const methods = [
      ...src.matchAll(/export (?:const|async function|function) (GET|POST|PATCH|PUT|DELETE)\b/g),
    ];
    return methods.map((m) => `${m[1]} ${urlPath}`);
  });
}

const documented = () => operations().map((o) => `${o.method.toUpperCase()} ${o.path}`);

describe("the spec matches the code", () => {
  it("documents exactly the implemented routes", () => {
    expect(documented().sort()).toEqual(implementedRoutes().sort());
    expect(implementedRoutes().length).toBeGreaterThanOrEqual(20);
  });

  it("is OpenAPI 3.1 with the required reusable schemas and both auth schemes", () => {
    const spec = buildSpec();
    expect(spec.openapi).toBe("3.1.0");
    for (const name of ["User", "Concert", "Hold", "Booking", "Availability", "Error"]) {
      expect(spec.components.schemas).toHaveProperty(name);
    }
    expect(Object.keys(spec.components.securitySchemes)).toEqual(["sessionCookie", "cronSecret"]);
    for (const p of ["/api/auth/csrf", "/api/auth/callback/credentials"]) {
      expect(spec.paths).toHaveProperty(p);
    }
    // Every $ref points at a component that exists.
    const refs = [...JSON.stringify(spec).matchAll(/"\$ref":"#\/components\/schemas\/([^"]+)"/g)];
    for (const [, name] of refs) expect(spec.components.schemas).toHaveProperty(name);
    expect(JSON.stringify(spec)).not.toMatch(/passwordHash|test-cron-secret/);
  });

  it("request bodies and query params come from the real validators", () => {
    const spec = buildSpec() as unknown as {
      paths: Record<
        string,
        Record<
          string,
          {
            requestBody?: {
              content: Record<string, { schema: { required?: string[]; properties: object } }>;
            };
            parameters?: { name: string }[];
          }
        >
      >;
    };
    const create = spec.paths["/api/concerts"].post.requestBody!.content["application/json"].schema;
    expect(create.required).toEqual([
      "title",
      "artistName",
      "venueName",
      "city",
      "startsAt",
      "capacity",
    ]);
    expect(create.properties).toHaveProperty("capacity", {
      type: "integer",
      minimum: 1,
      maximum: 100000,
    });
    expect(spec.paths["/api/concerts"].get.parameters!.map((p) => p.name)).toEqual([
      "city",
      "page",
      "pageSize",
    ]);
  });

  it("every example matches its schema", () => {
    for (const op of operations()) {
      for (const s of op.success) {
        const r = responses[s.body].safeParse(s.example);
        expect(r.success, `${op.method} ${op.path} ${s.status}: ${r.error?.message}`).toBe(true);
      }
      if (op.body) {
        const r = op.body.schema.safeParse(op.body.example);
        expect(r.success, `${op.method} ${op.path} body: ${r.error?.message}`).toBe(true);
      }
    }
    expect(responses.CsrfResponse.safeParse({ csrfToken: "x" }).success).toBe(true);
    expect(examples.registerBody).not.toHaveProperty("role");
  });
});

describe("real responses match the documented schemas", () => {
  const covered = new Set<string>();
  const ops = operations();

  /** Validates a real response against the spec entry for its method, path and status. */
  async function check(method: string, urlPath: string, res: Response) {
    const op = ops.find((o) => o.method === method && o.path === urlPath) as Operation;
    expect(op, `${method} ${urlPath} is documented`).toBeDefined();
    const body = await res.json();
    const success = op.success.find((s) => s.status === res.status);
    if (success) {
      const r = responses[success.body].safeParse(body);
      expect(r.success, `${method} ${urlPath} ${res.status}: ${r.error?.message}`).toBe(true);
      covered.add(`${method} ${urlPath} ${res.status}`);
    } else {
      const documentedError =
        (op.errors as number[]).includes(res.status) ||
        (res.status === 409 && op.conflicts?.includes(body.error?.code));
      expect(
        documentedError,
        `${method} ${urlPath} ${res.status} ${body.error?.code} is documented`,
      ).toBe(true);
      expect(ErrorBody.safeParse(body).success).toBe(true);
    }
    return body;
  }

  beforeAll(async () => {
    await resetDb();
  });

  it("a full user and organizer journey", async () => {
    await check("get", "/api/health", await healthRoute());

    // Register both roles.
    const org = (
      await check(
        "post",
        "/api/auth/register",
        await registerRoute(
          req("POST", {
            name: "Org",
            email: "org@spec.test",
            password: "long-enough-pw",
            role: "ORGANIZER",
          }),
        ),
      )
    ).user;
    const user = (
      await check(
        "post",
        "/api/auth/register",
        await registerRoute(
          req("POST", {
            name: "Fan",
            email: "fan@spec.test",
            password: "long-enough-pw",
          }),
        ),
      )
    ).user;
    await check(
      "post",
      "/api/auth/register",
      await registerRoute(
        req("POST", {
          name: "Fan",
          email: "fan@spec.test",
          password: "long-enough-pw",
        }),
      ),
    ); // 409 EMAIL_TAKEN
    await check("post", "/api/auth/register", await registerRoute(req("POST", { name: "" }))); // 422

    loginAs(null);
    await check("get", "/api/me", await meRoute());
    loginAs(user.id);
    await check("get", "/api/me", await meRoute());

    // Concerts.
    await check(
      "post",
      "/api/concerts",
      await concertsRoute.POST(req("POST", examples.createConcertBody)),
    ); // 403
    loginAs(org.id);
    const concert = (
      await check(
        "post",
        "/api/concerts",
        await concertsRoute.POST(
          req("POST", {
            ...examples.createConcertBody,
            capacity: 3,
          }),
        ),
      )
    ).concert;
    const c = ctx({ id: concert.id });
    await check(
      "get",
      "/api/concerts",
      await concertsRoute.GET(req("GET", undefined, {}, "?city=lisbon")),
    );
    await check(
      "get",
      "/api/concerts",
      await concertsRoute.GET(req("GET", undefined, {}, "?page=0")),
    );
    await check("get", "/api/concerts/{id}", await concertRoute.GET(req("GET"), c));
    await check(
      "patch",
      "/api/concerts/{id}",
      await concertRoute.PATCH(req("PATCH", { capacity: 4 }), c),
    );
    await check("get", "/api/concerts/{id}/availability", await availabilityRoute(req("GET"), c));

    // Holds.
    loginAs(user.id);
    await check(
      "post",
      "/api/concerts/{id}/holds",
      await concertHolds.POST(req("POST", { quantity: 9 }), c),
    ); // 422 (> max)
    const hold = (
      await check(
        "post",
        "/api/concerts/{id}/holds",
        await concertHolds.POST(req("POST", { quantity: 2 }), c),
      )
    ).hold;
    const hold2 = (
      await check(
        "post",
        "/api/concerts/{id}/holds",
        await concertHolds.POST(req("POST", { quantity: 1 }), c),
      )
    ).hold;
    await check(
      "post",
      "/api/concerts/{id}/holds",
      await concertHolds.POST(req("POST", { quantity: 2 }), c),
    ); // 409 INSUFFICIENT_INVENTORY
    await check("get", "/api/holds/{id}", await getHoldRoute(req("GET"), ctx({ id: hold.id })));
    await check("get", "/api/holds", await listHoldsRoute());
    await check("get", "/api/concerts/{id}/holds", await concertHolds.GET(req("GET"), c)); // 403 for a user

    // Confirm: 201, replay 200, missing key 400.
    const key = { "idempotency-key": "spec-key-1" };
    const booking = (
      await check(
        "post",
        "/api/holds/{id}/confirm",
        await confirmRoute(req("POST", undefined, key), ctx({ id: hold.id })),
      )
    ).booking;
    await check(
      "post",
      "/api/holds/{id}/confirm",
      await confirmRoute(req("POST", undefined, key), ctx({ id: hold.id })),
    );
    await check(
      "post",
      "/api/holds/{id}/confirm",
      await confirmRoute(req("POST"), ctx({ id: hold.id })),
    );
    await check("get", "/api/bookings", await listBookingsRoute());
    await check(
      "get",
      "/api/bookings/{id}",
      await getBookingRoute(req("GET"), ctx({ id: booking.id })),
    );

    // Cancellation.
    await check(
      "post",
      "/api/holds/{id}/cancel",
      await cancelHoldRoute(req("POST"), ctx({ id: hold2.id })),
    );
    await check(
      "post",
      "/api/holds/{id}/cancel",
      await cancelHoldRoute(req("POST"), ctx({ id: hold2.id })),
    ); // 409
    await check(
      "post",
      "/api/bookings/{id}/cancel",
      await cancelBookingRoute(req("POST"), ctx({ id: booking.id })),
    );

    // Organizer views.
    loginAs(org.id);
    await check("get", "/api/organizer/concerts", await organizerConcertsRoute(req("GET")));
    await check("get", "/api/concerts/{id}/holds", await concertHolds.GET(req("GET"), c));
    await check("get", "/api/concerts/{id}/bookings", await concertBookingsRoute(req("GET"), c));
    await check(
      "get",
      "/api/concerts/{id}/reconciliation",
      await reconciliationRoute(req("GET"), c),
    );

    // Internal.
    const bearer = { authorization: `Bearer ${cron.secret}` };
    await check(
      "get",
      "/api/internal/expire-holds",
      await sweepRoute.GET(req("GET", undefined, bearer)),
    );
    await check(
      "post",
      "/api/internal/expire-holds",
      await sweepRoute.POST(req("POST", undefined, bearer)),
    );
    await check(
      "get",
      "/api/internal/reconcile",
      await reconcileAllRoute(req("GET", undefined, bearer)),
    );
    await check("get", "/api/internal/reconcile", await reconcileAllRoute(req("GET"))); // 401
  });

  // Runs after the journey (tests in a file run in order).
  it("the journey exercised every documented success response", () => {
    const expected = ops.flatMap((o) => o.success.map((s) => `${o.method} ${o.path} ${s.status}`));
    expect([...covered].sort()).toEqual(expected.sort());
  });
});

describe("docs endpoints", () => {
  it("serves the spec, the Swagger UI page and only its allowlisted assets", async () => {
    const spec = await specRoute();
    expect(spec.status).toBe(200);
    expect((await spec.json()).openapi).toBe("3.1.0");

    const page = await docsRoute();
    expect(page.headers.get("content-type")).toContain("text/html");
    const html = await page.text();
    expect(html).toContain("/api/docs/swagger-ui-bundle.js");
    expect(html).not.toMatch(/https?:\/\//); // no third-party scripts or styles

    const asset = (name: string) => docsAssetRoute(req("GET"), ctx({ asset: name }));
    const css = await asset("swagger-ui.css");
    expect(css.status).toBe(200);
    expect(css.headers.get("content-type")).toContain("text/css");
    expect((await asset("swagger-ui-bundle.js")).status).toBe(200);
    expect(await (await asset("init.js")).text()).toContain('url: "/api/openapi.json"');
    for (const bad of ["package.json", "../../.env", "swagger-ui.js.map", "index.html"]) {
      expect((await asset(bad)).status).toBe(404);
    }
  });
});
