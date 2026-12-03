import { connection } from "next/server";
import { dbNow } from "@/server/db/client";
import { AppError } from "@/server/errors";
import { json, route } from "@/server/http";

const HEALTH_TIMEOUT_MS = 3_000;

// Liveness + database check for uptime monitors. Public; reveals nothing but up/down.
export const GET = route(async () => {
  await connection(); // never prerendered: it must check the database on every request
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new AppError(503, "SERVICE_UNAVAILABLE", "Database health check timed out")),
      HEALTH_TIMEOUT_MS,
    );
  });
  try {
    const time = await Promise.race([dbNow(), timeout]);
    return json({ status: "ok", database: "ok", time });
  } finally {
    clearTimeout(timer);
  }
});
