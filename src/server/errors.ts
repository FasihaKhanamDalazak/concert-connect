// Codes map 1:1 to the error responses documented in OpenAPI.
export const ERROR_CODES = [
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "EMAIL_TAKEN",
  "CAPACITY_BELOW_RESERVED",
  "CONCERT_CANCELLED",
  "CONCERT_UNAVAILABLE",
  "INSUFFICIENT_INVENTORY",
  "HOLD_EXPIRED",
  "HOLD_NOT_ACTIVE",
  "BOOKING_ALREADY_CANCELLED",
  "IDEMPOTENCY_KEY_REUSED",
  "VALIDATION_ERROR",
  "RATE_LIMITED",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, "BAD_REQUEST", message, details);
export const unauthorized = (message = "Authentication required") =>
  new AppError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You do not have access to this resource") =>
  new AppError(403, "FORBIDDEN", message);
export const notFound = (message = "Resource not found") => new AppError(404, "NOT_FOUND", message);
export const conflict = (code: ErrorCode, message: string) => new AppError(409, code, message);
export const validationError = (details: unknown) =>
  new AppError(422, "VALIDATION_ERROR", "Request validation failed", details);
export const rateLimited = (message = "Too many requests") =>
  new AppError(429, "RATE_LIMITED", message);
