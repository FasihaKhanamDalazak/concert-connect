import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  // Direct (non-pooled) connection, used by Prisma migrations. Falls back to DATABASE_URL.
  DIRECT_URL: z.string().url().optional(),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  HOLD_DURATION_MINUTES: z.coerce.number().int().positive().default(10),
  MAX_TICKETS_PER_HOLD: z.coerce.number().int().positive().default(6),
  // Max connections per app instance. Keep it small on serverless (Neon pools on its side).
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  // Shared secret for the internal expiration sweeper endpoint.
  CRON_SECRET: z.string().min(16).optional(),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

// Production must not run with the sweeper silently disabled.
const productionSchema = schema.refine((e) => e.NODE_ENV !== "production" || e.CRON_SECRET, {
  path: ["CRON_SECRET"],
  message: "CRON_SECRET is required in production (the expiry sweeper fails closed without it)",
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

// Lazy so `next build` doesn't need runtime secrets; fails fast on first real use.
export function getEnv(): Env {
  if (cached) return cached;
  const result = productionSchema.safeParse(process.env);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${issues.join("\n")}`);
  }
  return (cached = result.data);
}
