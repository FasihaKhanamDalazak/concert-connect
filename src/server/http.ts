import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, badRequest, validationError } from "./errors";

export const json = <T>(data: T, status = 200) => NextResponse.json(data, { status });

// Prisma codes meaning "the database could not be reached or was too busy". Usually nothing was
// committed, but a connection lost during COMMIT (P1017) leaves the outcome unknown, so clients
// retry with idempotency (confirm) or re-read state (holds) rather than assume.
const UNAVAILABLE_CODES = new Set([
  ...["P1001", "P1002", "P1008", "P1017", "P2024", "P2028"],
  // Network errors the pg adapter passes through as the error code (ECONNREFUSED observed when
  // the database went away after the pool had connected).
  ...["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "EPIPE"],
]);

/**
 * True when the request failed because the database was unreachable or overloaded, not because of
 * the request. Each shape below was observed from the real client (tests/integration/production.test.ts).
 * Raw-query failures (P2010) count only for connection messages: P2010 also carries real SQL
 * errors such as deadlocks, which must stay visible as 500s.
 */
export function isDatabaseUnavailable(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string" && UNAVAILABLE_CODES.has(code)) return true;
  if (
    code === "P2010" &&
    /Can't reach database server|Connection terminated|Server has closed the connection/.test(
      err.message,
    )
  ) {
    return true;
  }
  // The pg driver, unwrapped: the pool could not get a connection in time, or a new connection
  // timed out or dropped (both messages observed in tests).
  return /^(timeout exceeded when trying to connect|Connection terminated)/.test(err.message);
}

/** Seconds a client should wait before retrying after a 503. */
export const RETRY_AFTER_SECONDS = 5;

export function errorResponse(err: unknown) {
  if (isDatabaseUnavailable(err)) {
    console.error(err);
    return NextResponse.json(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "The service is temporarily unavailable. Please retry shortly.",
        },
      },
      { status: 503, headers: { "Retry-After": String(RETRY_AFTER_SECONDS) } },
    );
  }
  if (err instanceof AppError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status },
    );
  }
  // Never leak internals: log server-side, return a generic body.
  console.error(err);
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "Internal server error" } },
    { status: 500 },
  );
}

// Wraps a route handler so thrown AppErrors become the standard error body.
export function route<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (err) {
      // Next.js signals redirects, notFound() and "this route is dynamic" by throwing; let those through.
      unstable_rethrow(err);
      return errorResponse(err);
    }
  };
}

// Invalid query parameters -> 422, same shape as body validation.
export function parseQuery<S extends z.ZodType>(req: Request, schema: S): z.output<S> {
  const raw = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw validationError(z.flattenError(parsed.error));
  return parsed.data;
}

// Malformed JSON -> 400; well-formed but invalid -> 422.
export async function parseBody<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw validationError(z.flattenError(parsed.error));
  return parsed.data;
}
