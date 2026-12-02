import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, badRequest, validationError } from "./errors";

export const json = <T>(data: T, status = 200) => NextResponse.json(data, { status });

export function errorResponse(err: unknown) {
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
