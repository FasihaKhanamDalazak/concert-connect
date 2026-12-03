import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "../env";

// Reuse one client across hot reloads in dev so we don't exhaust connections.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function getDb(): PrismaClient {
  globalForPrisma.prisma ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: getEnv().DATABASE_URL,
      max: getEnv().DATABASE_POOL_MAX,
      // pg waits forever for a connection by default; fail fast instead of hanging a request.
      // 10s leaves room for Neon cold starts.
      connectionTimeoutMillis: 10_000,
    }),
  });
  return globalForPrisma.prisma;
}

// Many requests for one concert queue on its row lock; let them wait their turn instead of
// failing with a transaction-start timeout.
export const INVENTORY_TX_OPTIONS = { maxWait: 15_000, timeout: 15_000 } as const;

/** The database clock: the one clock every timestamp and time comparison uses. */
export async function dbNow(): Promise<Date> {
  const [{ now }] = await getDb().$queryRaw<{ now: Date }[]>`SELECT now()`;
  return now;
}
