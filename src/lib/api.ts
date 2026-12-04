import type { z } from "zod";
import type { ErrorCode } from "@/server/errors";
import type { responses } from "@/server/openapi/schemas";

// Type-only imports: response types come from the same schemas the API is tested against, and
// nothing from src/server ends up in the browser bundle (enforced by the ESLint boundary rule).
type Responses = typeof responses;
export type ApiResponse<K extends keyof Responses> = z.infer<Responses[K]>;
export type Concert = ApiResponse<"ConcertResponse">["concert"];

export type ApiErrorCode = ErrorCode | "NETWORK_ERROR";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    /** Seconds to wait before retrying, from Retry-After (sent with 503 and 429). */
    readonly retryAfter: number | null = null,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// Server clock minus browser clock, in ms, from the Date header of the latest API response.
// shortcut: Date has 1 s resolution and is the app server's clock (NTP-synced with the database
// in practice); good enough for a countdown the server does not rely on.
let clockOffsetMs = 0;

/** The current time on the server's clock, for countdowns to server timestamps (e.g. expiresAt). */
export const serverNow = () => Date.now() + clockOffsetMs;

type Options = { method?: string; json?: unknown; headers?: Record<string, string> };

/** Calls the SlotSync API on the same origin. Resolves with the JSON body or throws ApiError. */
export async function api<T>(path: string, { method = "GET", json, headers }: Options = {}) {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: {
        accept: "application/json",
        ...(json !== undefined && { "content-type": "application/json" }),
        ...headers,
      },
      body: json === undefined ? undefined : JSON.stringify(json),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Could not reach Concert Connect. Check your connection.",
    );
  }

  const serverDate = Date.parse(res.headers.get("date") ?? "");
  if (Number.isFinite(serverDate)) clockOffsetMs = serverDate - Date.now();

  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return body as T;

  const error = (body as { error?: { code?: ApiErrorCode; message?: string; details?: unknown } })
    ?.error;
  const retryAfter = Number.parseInt(res.headers.get("retry-after") ?? "", 10);
  throw new ApiError(
    res.status,
    error?.code ?? "INTERNAL_ERROR",
    error?.message ?? `The request failed with status ${res.status}.`,
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    error?.details,
  );
}
