import { z } from "zod";
import { getEnv } from "../env";
import type { ErrorCode } from "../errors";
import {
  CreateConcertInput,
  ListConcertsQuery,
  OrganizerConcertsQuery,
  UpdateConcertInput,
} from "../services/concerts";
import { CreateHoldInput } from "../services/holds";
import { RegisterInput } from "../services/users";
import { examples as ex } from "./examples";
import { registry, type ResponseName } from "./schemas";

type Method = "get" | "post" | "patch";
type Auth = "public" | "optionalSession" | "session" | "organizer" | "cron";

export type Operation = {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  description?: string;
  auth: Auth;
  idParam?: string;
  query?: z.ZodObject;
  body?: { schema: z.ZodType; example: unknown };
  idempotencyKey?: boolean;
  success: { status: number; body: ResponseName; description: string; example: unknown }[];
  errors: (400 | 401 | 403 | 404 | 422 | 429)[];
  conflicts?: ErrorCode[];
};

const sessionNote =
  "Requires a logged-in session (cookie set by `POST /api/auth/callback/credentials`).";
const authText: Record<Auth, string> = {
  public: "Public.",
  optionalSession: "Public; a logged-in organizer also sees their own drafts.",
  session: sessionNote,
  organizer: `${sessionNote} Role: ORGANIZER, and only for their own concerts (403 otherwise).`,
  cron: "Internal: `Authorization: Bearer <CRON_SECRET>`. Fails closed when CRON_SECRET is unset.",
};

/** Every API route. tests/integration/openapi.test.ts checks this list against the route files. */
export function operations(): Operation[] {
  const { HOLD_DURATION_MINUTES } = getEnv();
  return [
    {
      method: "get",
      path: "/api/health",
      tag: "Operations",
      summary: "Health check",
      description:
        "Checks that the app can query the database within 3 seconds. `503` when it cannot. For uptime monitors and load balancers.",
      auth: "public",
      success: [
        { status: 200, body: "HealthResponse", description: "Healthy", example: ex.health },
      ],
      errors: [],
    },
    {
      method: "post",
      path: "/api/auth/register",
      tag: "Auth",
      summary: "Register a user or organizer",
      description:
        "Creates an account; does not log in. Rate limited to 5 requests per 15 minutes per IP (before any password hashing).",
      auth: "public",
      body: { schema: RegisterInput, example: ex.registerBody },
      success: [{ status: 201, body: "UserResponse", description: "Created", example: ex.user }],
      errors: [400, 422, 429],
      conflicts: ["EMAIL_TAKEN"],
    },
    {
      method: "get",
      path: "/api/me",
      tag: "Auth",
      summary: "The logged-in user",
      description: "Handy to check from Swagger UI that the session cookie works.",
      auth: "session",
      success: [{ status: 200, body: "UserResponse", description: "OK", example: ex.user }],
      errors: [401, 404],
    },
    {
      method: "get",
      path: "/api/concerts",
      tag: "Concerts",
      summary: "List upcoming published concerts",
      description: "Soonest first. Filter by city (case-insensitive). Paged.",
      auth: "public",
      query: ListConcertsQuery,
      success: [
        { status: 200, body: "ConcertListResponse", description: "OK", example: ex.concertList },
      ],
      errors: [422],
    },
    {
      method: "post",
      path: "/api/concerts",
      tag: "Concerts",
      summary: "Create a concert",
      description:
        "`availableTickets` starts equal to `capacity`; `organizerId` comes from the session (body fields such as `organizerId` or `availableTickets` are ignored).",
      auth: "organizer",
      body: { schema: CreateConcertInput, example: ex.createConcertBody },
      success: [
        { status: 201, body: "ConcertResponse", description: "Created", example: ex.concert },
      ],
      errors: [400, 401, 403, 422],
    },
    {
      method: "get",
      path: "/api/organizer/concerts",
      tag: "Concerts",
      summary: "Your concerts (organizer)",
      description:
        "Every concert you organize: drafts, cancelled and past shows included. Latest show first. Paged.",
      auth: "organizer",
      query: OrganizerConcertsQuery,
      success: [
        { status: 200, body: "ConcertListResponse", description: "OK", example: ex.concertList },
      ],
      errors: [401, 403, 422],
    },
    {
      method: "get",
      path: "/api/concerts/{id}",
      tag: "Concerts",
      summary: "Concert details",
      description: "Drafts are 404 for everyone but their organizer.",
      auth: "optionalSession",
      idParam: "Concert id",
      success: [{ status: 200, body: "ConcertResponse", description: "OK", example: ex.concert }],
      errors: [404],
    },
    {
      method: "patch",
      path: "/api/concerts/{id}",
      tag: "Concerts",
      summary: "Update your concert",
      description:
        "Partial update. A capacity change keeps the reserved count (held + booked) and cannot go below it. Setting `status: CANCELLED` releases every active hold in the same transaction; confirmed bookings are kept. A cancelled concert cannot be modified.",
      auth: "organizer",
      idParam: "Concert id",
      body: { schema: UpdateConcertInput, example: ex.updateConcertBody },
      success: [
        { status: 200, body: "ConcertResponse", description: "Updated", example: ex.concert },
      ],
      errors: [400, 401, 403, 404, 422],
      conflicts: ["CAPACITY_BELOW_RESERVED", "CONCERT_CANCELLED"],
    },
    {
      method: "get",
      path: "/api/concerts/{id}/availability",
      tag: "Concerts",
      summary: "Ticket availability",
      description:
        "**Informational only.** The number can change the moment after it is read; whether a hold succeeds is decided inside the hold transaction under the concert row lock, never by this endpoint.",
      auth: "optionalSession",
      idParam: "Concert id",
      success: [
        { status: 200, body: "AvailabilityResponse", description: "OK", example: ex.availability },
      ],
      errors: [404],
    },
    {
      method: "post",
      path: "/api/concerts/{id}/holds",
      tag: "Holds",
      summary: "Hold tickets",
      description: `Reserves 1 or more tickets, up to every ticket left, for ${HOLD_DURATION_MINUTES} minutes (database clock). One transaction: lock the concert row, release overdue holds, conditionally decrement \`availableTickets\`, insert the hold and its ledger entry. When too few tickets remain the response is \`409 INSUFFICIENT_INVENTORY\` with \`details: { requested, available }\`; nothing is reserved.`,
      auth: "session",
      idParam: "Concert id",
      body: { schema: CreateHoldInput, example: { quantity: 2 } },
      success: [{ status: 201, body: "HoldResponse", description: "Held", example: ex.hold }],
      errors: [400, 401, 404, 422],
      conflicts: ["INSUFFICIENT_INVENTORY", "CONCERT_CANCELLED", "CONCERT_UNAVAILABLE"],
    },
    {
      method: "get",
      path: "/api/concerts/{id}/holds",
      tag: "Organizer",
      summary: "Active holds for your concert",
      description: "Holds reserving tickets right now (not yet overdue), soonest-expiring first.",
      auth: "organizer",
      idParam: "Concert id",
      success: [
        {
          status: 200,
          body: "OrganizerHoldListResponse",
          description: "OK",
          example: ex.organizerHolds,
        },
      ],
      errors: [401, 403, 404],
    },
    {
      method: "get",
      path: "/api/concerts/{id}/bookings",
      tag: "Organizer",
      summary: "Bookings for your concert",
      description: "Confirmed and cancelled, newest first.",
      auth: "organizer",
      idParam: "Concert id",
      success: [
        {
          status: 200,
          body: "OrganizerBookingListResponse",
          description: "OK",
          example: ex.organizerBookings,
        },
      ],
      errors: [401, 403, 404],
    },
    {
      method: "get",
      path: "/api/concerts/{id}/reconciliation",
      tag: "Organizer",
      summary: "Reconcile your concert's inventory",
      description:
        "Checks `availableTickets = capacity − active holds − confirmed bookings`, `availableTickets = capacity + ledger sum`, no overselling, and that every hold and booking has exactly the ledger rows its status implies. Reports discrepancies; never repairs.",
      auth: "organizer",
      idParam: "Concert id",
      success: [
        {
          status: 200,
          body: "ReconciliationResponse",
          description: "Report (ok: false lists the discrepancies)",
          example: ex.reconciliation,
        },
      ],
      errors: [401, 403, 404],
    },
    {
      method: "get",
      path: "/api/holds",
      tag: "Holds",
      summary: "Your active holds",
      description:
        "Holds that still count against inventory, soonest to expire first. Overdue holds are left out by the database clock even before the sweeper releases them.",
      auth: "session",
      success: [{ status: 200, body: "HoldListResponse", description: "OK", example: ex.holdList }],
      errors: [401],
    },
    {
      method: "get",
      path: "/api/holds/{id}",
      tag: "Holds",
      summary: "Your hold",
      description:
        "An overdue hold is reported as EXPIRED even before anything has released it. Someone else's hold is 404.",
      auth: "session",
      idParam: "Hold id",
      success: [{ status: 200, body: "HoldResponse", description: "OK", example: ex.hold }],
      errors: [401, 404],
    },
    {
      method: "post",
      path: "/api/holds/{id}/confirm",
      tag: "Bookings",
      summary: "Confirm your hold into a booking (idempotent)",
      description:
        "Requires an `Idempotency-Key` header (use a fresh UUID per purchase attempt and reuse it for retries).\n\n" +
        "- First request: `201` with the new booking.\n" +
        "- Retry with the same key (e.g. after a timeout): `200` with the **same** booking and header `Idempotent-Replayed: true`; nothing new is written. Simultaneous retries are safe: exactly one booking is created and every caller receives it.\n" +
        "- Same key for a different hold: `409 IDEMPOTENCY_KEY_REUSED`.\n\n" +
        "Keys are scoped to the user. A hold that expired before the confirm got the concert lock is `409 HOLD_EXPIRED` and its tickets are released.",
      auth: "session",
      idParam: "Hold id",
      idempotencyKey: true,
      success: [
        { status: 201, body: "BookingResponse", description: "Booked", example: ex.booking },
        {
          status: 200,
          body: "BookingResponse",
          description:
            "Replay of an earlier request with the same key (header `Idempotent-Replayed: true`)",
          example: ex.booking,
        },
      ],
      errors: [400, 401, 404, 422],
      conflicts: [
        "IDEMPOTENCY_KEY_REUSED",
        "HOLD_EXPIRED",
        "HOLD_NOT_ACTIVE",
        "CONCERT_CANCELLED",
        "CONCERT_UNAVAILABLE",
      ],
    },
    {
      method: "post",
      path: "/api/holds/{id}/cancel",
      tag: "Holds",
      summary: "Cancel your hold",
      description:
        "Releases the tickets exactly once. A hold that is already confirmed, cancelled or expired is 409; an overdue hold is 409 HOLD_EXPIRED (and is released as expired).",
      auth: "session",
      idParam: "Hold id",
      success: [
        { status: 200, body: "HoldResponse", description: "Cancelled", example: ex.cancelledHold },
      ],
      errors: [401, 404],
      conflicts: ["HOLD_NOT_ACTIVE", "HOLD_EXPIRED"],
    },
    {
      method: "get",
      path: "/api/bookings",
      tag: "Bookings",
      summary: "Your bookings",
      description: "Newest first, with a concert summary.",
      auth: "session",
      success: [
        { status: 200, body: "BookingListResponse", description: "OK", example: ex.bookingList },
      ],
      errors: [401],
    },
    {
      method: "get",
      path: "/api/bookings/{id}",
      tag: "Bookings",
      summary: "Your booking",
      description: "Someone else's booking is 404.",
      auth: "session",
      idParam: "Booking id",
      success: [
        {
          status: 200,
          body: "BookingDetailResponse",
          description: "OK",
          example: ex.bookingDetail,
        },
      ],
      errors: [401, 404],
    },
    {
      method: "post",
      path: "/api/bookings/{id}/cancel",
      tag: "Bookings",
      summary: "Cancel your booking",
      description:
        "Returns the tickets to sale exactly once. Not possible once the concert has started.",
      auth: "session",
      idParam: "Booking id",
      success: [
        {
          status: 200,
          body: "BookingDetailResponse",
          description: "Cancelled",
          example: ex.cancelledBookingDetail,
        },
      ],
      errors: [401, 404],
      conflicts: ["BOOKING_ALREADY_CANCELLED", "CONCERT_UNAVAILABLE"],
    },
    ...(["get", "post"] as const).map((method): Operation => ({
      method,
      path: "/api/internal/expire-holds",
      tag: "Internal",
      summary: `Sweep expired holds (${method === "get" ? "Vercel Cron" : "manual run"})`,
      description:
        "Releases overdue holds for up to 200 concerts per run, one concert per transaction under its row lock; safe to run concurrently. Also deletes rate-limit windows older than a day.",
      auth: "cron",
      success: [{ status: 200, body: "SweepResponse", description: "OK", example: ex.sweep }],
      errors: [401],
    })),
    {
      method: "get",
      path: "/api/internal/reconcile",
      tag: "Internal",
      summary: "Reconcile every concert",
      description:
        "Same checks as the organizer endpoint, for all concerts; lists only failing ones.",
      auth: "cron",
      success: [
        { status: 200, body: "ReconcileAllResponse", description: "OK", example: ex.reconcileAll },
      ],
      errors: [401],
    },
  ];
}

const errorText: Record<number, [string, ErrorCode, string]> = {
  400: [
    "Malformed request (invalid JSON or missing required header)",
    "BAD_REQUEST",
    "Malformed JSON body",
  ],
  401: ["Not logged in (or invalid cron secret)", "UNAUTHORIZED", "Authentication required"],
  403: [
    "Logged in, but not allowed (wrong role, or not your concert)",
    "FORBIDDEN",
    "You do not have access to this resource",
  ],
  404: ["Not found, or not yours", "NOT_FOUND", "Concert not found"],
  422: [
    "Validation failed; `details.fieldErrors` names the fields",
    "VALIDATION_ERROR",
    "Request validation failed",
  ],
  429: ["Too many requests; retry after the window", "RATE_LIMITED", "Too many requests"],
};

const conflictText: Partial<Record<ErrorCode, string>> = {
  EMAIL_TAKEN: "An account with this email already exists",
  CAPACITY_BELOW_RESERVED: "Capacity cannot be lower than the 7 tickets already held or booked",
  CONCERT_CANCELLED: "This concert has been cancelled",
  CONCERT_UNAVAILABLE: "This concert has already started",
  INSUFFICIENT_INVENTORY: "Not enough tickets available",
  HOLD_EXPIRED: "This hold has expired; its tickets were released",
  HOLD_NOT_ACTIVE: "This hold is already confirmed",
  BOOKING_ALREADY_CANCELLED: "This booking is already cancelled",
  IDEMPOTENCY_KEY_REUSED: "This Idempotency-Key was already used for a different request",
};

const errorExample = (code: ErrorCode, message: string, details?: unknown) => ({
  error: { code, message, ...(details !== undefined && { details }) },
});

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

function toOpenApiOperation(op: Operation) {
  const parameters: object[] = [];
  if (op.idParam) {
    parameters.push({
      name: "id",
      in: "path",
      required: true,
      description: `${op.idParam} (UUID; anything else is 404)`,
      schema: { type: "string", format: "uuid" },
    });
  }
  if (op.query) {
    const schema = z.toJSONSchema(op.query, { io: "input" }) as {
      properties: Record<string, object>;
      required?: string[];
    };
    for (const [name, s] of Object.entries(schema.properties)) {
      parameters.push({
        name,
        in: "query",
        required: !!schema.required?.includes(name),
        schema: s,
      });
    }
  }
  if (op.idempotencyKey) {
    parameters.push({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      description:
        "1-255 visible ASCII characters; a UUID per purchase attempt. Missing → 400, malformed → 422.",
      schema: { type: "string", minLength: 1, maxLength: 255, pattern: "^[\\x21-\\x7E]+$" },
      example: "5b0b6a52-8f3c-4b1e-9a57-3c2f1d0e9b11",
    });
  }

  const responses: Record<string, object> = {};
  for (const s of op.success) {
    responses[s.status] = {
      description: s.description,
      ...(op.idempotencyKey &&
        s.status === 200 && {
          headers: {
            "Idempotent-Replayed": { schema: { type: "string", enum: ["true"] } },
          },
        }),
      content: { "application/json": { schema: ref(s.body), example: s.example } },
    };
  }
  for (const status of op.errors) {
    const [description, code, message] = errorText[status];
    const details =
      status === 422
        ? { formErrors: [], fieldErrors: { "<field>": ["<what is wrong>"] } }
        : undefined;
    responses[status] = {
      description,
      content: {
        "application/json": { schema: ref("Error"), example: errorExample(code, message, details) },
      },
    };
  }
  if (op.conflicts?.length) {
    responses[409] = {
      description: `Conflict: ${op.conflicts.map((c) => `\`${c}\``).join(", ")}`,
      content: {
        "application/json": {
          schema: ref("Error"),
          examples: Object.fromEntries(
            op.conflicts.map((code) => [
              code,
              {
                value: errorExample(
                  code,
                  conflictText[code] ?? code,
                  code === "INSUFFICIENT_INVENTORY" ? { requested: 4, available: 1 } : undefined,
                ),
              },
            ]),
          ),
        },
      },
    };
  }
  responses[500] = {
    description: "Unexpected error (details are logged server-side, never returned)",
    content: {
      "application/json": {
        schema: ref("Error"),
        example: errorExample("INTERNAL_ERROR", "Internal server error"),
      },
    },
  };

  responses[503] = {
    description:
      "Database unreachable or overloaded. Retry after `Retry-After` seconds. Usually nothing was written; if the connection dropped during commit the outcome is unknown, so re-read state (or, for confirm, retry with the same Idempotency-Key).",
    headers: { "Retry-After": { schema: { type: "integer" }, example: 5 } },
    content: {
      "application/json": {
        schema: ref("Error"),
        example: errorExample(
          "SERVICE_UNAVAILABLE",
          "The service is temporarily unavailable. Please retry shortly.",
        ),
      },
    },
  };

  return {
    tags: [op.tag],
    summary: op.summary,
    description: `${op.description ?? ""}\n\n**Auth:** ${authText[op.auth]}`.trim(),
    ...(op.auth === "session" || op.auth === "organizer"
      ? { security: [{ sessionCookie: [] }] }
      : op.auth === "cron"
        ? { security: [{ cronSecret: [] }] }
        : { security: [] }),
    ...(parameters.length && { parameters }),
    ...(op.body && {
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: stripNoise(z.toJSONSchema(op.body.schema, { io: "input" })),
            example: op.body.example,
          },
        },
      },
    }),
    responses,
  };
}

/** Drops the $schema marker and Zod's long regexes where a `format` already says the same. */
function stripNoise(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(stripNoise);
  if (schema && typeof schema === "object") {
    const out: Record<string, unknown> = {};
    const s = schema as Record<string, unknown>;
    for (const [k, v] of Object.entries(s)) {
      if (k === "$schema" || (k === "pattern" && "format" in s)) continue;
      out[k] = stripNoise(v);
    }
    return out;
  }
  return schema;
}

/** Auth.js endpoints (served by the [...nextauth] catch-all), documented so Swagger UI can log in. */
const authJsPaths = {
  "/api/auth/csrf": {
    get: {
      tags: ["Session"],
      summary: "Step 1: get a CSRF token",
      description: "Also sets the CSRF cookie. Use the token in the login form below.",
      security: [],
      responses: {
        200: {
          description: "OK",
          content: {
            "application/json": { schema: ref("CsrfResponse"), example: { csrfToken: "4f1c…" } },
          },
        },
      },
    },
  },
  "/api/auth/callback/credentials": {
    post: {
      tags: ["Session"],
      summary: "Step 2: log in",
      description:
        "Sets the httpOnly session cookie, which the browser then sends on every request, so all protected endpoints in this page work after this call. " +
        "Send `X-Auth-Return-Redirect: 1` to get JSON instead of a redirect. " +
        "**A failed login is still HTTP 200**: the returned `url` contains `error=CredentialsSignin`. Wrong email, wrong password and rate limiting (10 attempts per 15 min per IP) are deliberately indistinguishable.",
      security: [],
      parameters: [
        {
          name: "X-Auth-Return-Redirect",
          in: "header",
          required: true,
          schema: { type: "string", enum: ["1"] },
          example: "1",
        },
      ],
      requestBody: {
        required: true,
        content: {
          "application/x-www-form-urlencoded": {
            schema: {
              type: "object",
              required: ["csrfToken", "email", "password"],
              properties: {
                csrfToken: { type: "string", description: "From step 1" },
                email: { type: "string", format: "email" },
                password: { type: "string", format: "password" },
              },
            },
          },
        },
      },
      responses: {
        200: {
          description:
            "Logged in (url has no `error`), or failed (url has `error=CredentialsSignin`)",
          content: {
            "application/json": {
              schema: ref("AuthRedirectResponse"),
              examples: {
                success: { value: { url: "http://localhost:3000/" } },
                failure: {
                  value: {
                    url: "http://localhost:3000/login?error=CredentialsSignin&code=credentials",
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  "/api/auth/session": {
    get: {
      tags: ["Session"],
      summary: "Current session",
      description: "`null` when logged out.",
      security: [],
      responses: {
        200: {
          description: "OK",
          content: {
            "application/json": {
              schema: {
                anyOf: [
                  {
                    type: "object",
                    properties: {
                      user: {
                        type: "object",
                        properties: {
                          id: { type: "string", format: "uuid" },
                          name: { type: "string" },
                          email: { type: "string" },
                          role: { type: "string", enum: ["USER", "ORGANIZER"] },
                        },
                      },
                      expires: { type: "string", format: "date-time" },
                    },
                  },
                  { type: "null" },
                ],
              },
            },
          },
        },
      },
    },
  },
  "/api/auth/signout": {
    post: {
      tags: ["Session"],
      summary: "Log out",
      description: "Clears the session cookie. Needs a CSRF token from step 1.",
      security: [],
      parameters: [
        {
          name: "X-Auth-Return-Redirect",
          in: "header",
          required: true,
          schema: { type: "string", enum: ["1"] },
        },
      ],
      requestBody: {
        required: true,
        content: {
          "application/x-www-form-urlencoded": {
            schema: {
              type: "object",
              required: ["csrfToken"],
              properties: { csrfToken: { type: "string" } },
            },
          },
        },
      },
      responses: {
        200: {
          description: "Logged out",
          content: { "application/json": { schema: ref("AuthRedirectResponse") } },
        },
      },
    },
  },
};

export function buildSpec() {
  const paths: Record<string, Record<string, unknown>> = structuredClone(authJsPaths);
  for (const op of operations()) {
    paths[op.path] ??= {};
    paths[op.path][op.method] = toOpenApiOperation(op);
  }
  const { schemas } = z.toJSONSchema(registry, {
    uri: (id) => `#/components/schemas/${id}`,
  }) as { schemas: Record<string, Record<string, unknown>> };
  for (const s of Object.values(schemas)) delete s.$schema;

  return {
    openapi: "3.1.0",
    info: {
      title: "SlotSync API",
      version: "1.0.0",
      description:
        "Concert ticket reservations with database-enforced inventory: no overselling, hold expiry, idempotent confirmation.\n\n" +
        "**Trying it here:** register (`POST /api/auth/register`), then `GET /api/auth/csrf` and `POST /api/auth/callback/credentials` with that token. " +
        "The browser keeps the httpOnly session cookie, so every protected endpoint on this page then runs as that user; `GET /api/me` shows who you are. " +
        "To act as an organizer, register with `role: ORGANIZER`.\n\n" +
        "All errors share one shape: `{ error: { code, message, details? } }`.",
    },
    tags: [
      { name: "Session", description: "Log in from this page (Auth.js)" },
      { name: "Auth" },
      { name: "Concerts" },
      { name: "Holds" },
      { name: "Bookings" },
      { name: "Organizer", description: "Views for the concert's own organizer" },
      { name: "Internal", description: "Cron and operations; bearer secret" },
      { name: "Operations", description: "Health" },
    ],
    paths,
    components: {
      schemas,
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "authjs.session-token",
          description:
            "httpOnly cookie set by the login call; the browser sends it automatically (on HTTPS it is named `__Secure-authjs.session-token`). Nothing to paste here.",
        },
        cronSecret: { type: "http", scheme: "bearer", description: "CRON_SECRET" },
      },
    },
  };
}
