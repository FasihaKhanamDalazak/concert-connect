import { getDb } from "../db/client";
import { requireOwnConcert } from "./concerts";

type Figures = {
  concertId: string;
  capacity: number;
  available: number;
  active: number;
  confirmed: number;
  ledger: number;
};

type ItemProblem = {
  concertId: string;
  kind: "HOLD" | "BOOKING";
  id: string;
  status: string;
  problem: string;
};

export type Discrepancy = { code: string; message: string; id?: string };

export type ConcertReport = {
  concertId: string;
  ok: boolean;
  figures: Omit<Figures, "concertId">;
  discrepancies: Discrepancy[];
};

/** Cap on item-level problems returned per run, so a badly broken database cannot blow up a response. */
const MAX_ITEM_PROBLEMS = 100;

/**
 * Checks the inventory invariants straight from the database and reports every discrepancy.
 * It never repairs anything: a mismatch means a bug or a manual edit, and a human must look.
 *
 * Each invariant is computed inside ONE statement, which PostgreSQL runs on one snapshot, so a
 * writer committing mid-check cannot cause a false alarm (computing the counts in separate queries
 * does: see ARCHITECTURE.md). The two queries never compare figures with each other, so they need
 * no shared snapshot. Reads take no locks: safe while traffic is live. `null` checks every concert.
 */
async function reconcile(concertId: string | null): Promise<ConcertReport[]> {
  const db = getDb();
  const [figures, items] = await Promise.all([
    db.$queryRaw<Figures[]>`
        SELECT c.id AS "concertId", c.capacity, c."availableTickets" AS available,
          COALESCE(h.active, 0)::int AS active,
          COALESCE(b.confirmed, 0)::int AS confirmed,
          COALESCE(l.ledger, 0)::int AS ledger
        FROM "Concert" c
        LEFT JOIN (SELECT "concertId", SUM(quantity) AS active FROM "Hold"
                   WHERE status = 'ACTIVE' GROUP BY 1) h ON h."concertId" = c.id
        LEFT JOIN (SELECT "concertId", SUM(quantity) AS confirmed FROM "Booking"
                   WHERE status = 'CONFIRMED' GROUP BY 1) b ON b."concertId" = c.id
        LEFT JOIN (SELECT "concertId", SUM(quantity) AS ledger FROM "InventoryLedger"
                   GROUP BY 1) l ON l."concertId" = c.id
        WHERE ${concertId}::uuid IS NULL OR c.id = ${concertId}::uuid
        ORDER BY c."createdAt", c.id`,
    // Every hold and booking must carry exactly the ledger rows its status implies.
    db.$queryRaw<ItemProblem[]>`
        WITH hold_rows AS (
          SELECT h."concertId", h.id, h.status::text AS status, h.quantity,
            count(*) FILTER (WHERE l.operation = 'HOLD_CREATED' AND l.quantity = -h.quantity) AS created,
            count(*) FILTER (WHERE l.operation = 'HOLD_CREATED') AS created_any,
            count(*) FILTER (WHERE l.operation = 'HOLD_EXPIRED') AS expired,
            count(*) FILTER (WHERE l.operation = 'HOLD_CANCELLED') AS cancelled,
            EXISTS (SELECT 1 FROM "Booking" bk WHERE bk."holdId" = h.id) AS has_booking
          FROM "Hold" h LEFT JOIN "InventoryLedger" l ON l."holdId" = h.id
          WHERE ${concertId}::uuid IS NULL OR h."concertId" = ${concertId}::uuid
          GROUP BY h.id
        ), booking_rows AS (
          SELECT b."concertId", b.id, b.status::text AS status,
            count(*) FILTER (WHERE l.operation = 'BOOKING_CONFIRMED') AS confirmed,
            count(*) FILTER (WHERE l.operation = 'BOOKING_CANCELLED' AND l.quantity = b.quantity) AS cancelled,
            count(*) FILTER (WHERE l.operation = 'BOOKING_CANCELLED') AS cancelled_any,
            (SELECT status::text FROM "Hold" WHERE id = b."holdId") AS hold_status
          FROM "Booking" b LEFT JOIN "InventoryLedger" l ON l."bookingId" = b.id
          WHERE ${concertId}::uuid IS NULL OR b."concertId" = ${concertId}::uuid
          GROUP BY b.id
        )
        SELECT "concertId", 'HOLD' AS kind, id, status,
          CASE
            WHEN created <> 1 OR created_any <> 1 THEN 'expected one HOLD_CREATED row for -quantity'
            WHEN expired <> (status = 'EXPIRED')::int THEN 'HOLD_EXPIRED rows do not match status'
            WHEN cancelled <> (status = 'CANCELLED')::int THEN 'HOLD_CANCELLED rows do not match status'
            ELSE 'CONFIRMED status and booking do not match'
          END AS problem
        FROM hold_rows
        WHERE created <> 1 OR created_any <> 1
           OR expired <> (status = 'EXPIRED')::int
           OR cancelled <> (status = 'CANCELLED')::int
           OR has_booking <> (status = 'CONFIRMED')
        UNION ALL
        SELECT "concertId", 'BOOKING', id, status,
          CASE
            WHEN confirmed <> 1 THEN 'expected one BOOKING_CONFIRMED row'
            WHEN hold_status <> 'CONFIRMED' THEN 'its hold is ' || hold_status || ', not CONFIRMED'
            ELSE 'BOOKING_CANCELLED rows do not match status'
          END
        FROM booking_rows
        WHERE confirmed <> 1
           OR cancelled <> (status = 'CANCELLED')::int
           OR cancelled_any <> (status = 'CANCELLED')::int
           OR hold_status <> 'CONFIRMED'
        LIMIT ${MAX_ITEM_PROBLEMS}`,
  ]);

  return figures.map(({ concertId: id, ...f }) => {
    const discrepancies: Discrepancy[] = [];
    if (f.active + f.confirmed > f.capacity) {
      discrepancies.push({
        code: "OVERSOLD",
        message: `${f.active} held + ${f.confirmed} booked exceeds capacity ${f.capacity}`,
      });
    }
    const expected = f.capacity - f.active - f.confirmed;
    if (f.available !== expected) {
      discrepancies.push({
        code: "AVAILABLE_MISMATCH",
        message: `availableTickets is ${f.available}; capacity - held - booked is ${expected}`,
      });
    }
    if (f.available !== f.capacity + f.ledger) {
      discrepancies.push({
        code: "LEDGER_MISMATCH",
        message: `availableTickets is ${f.available}; capacity + ledger is ${f.capacity + f.ledger}`,
      });
    }
    for (const item of items.filter((i) => i.concertId === id)) {
      discrepancies.push({
        code: `${item.kind}_INCONSISTENT`,
        message: `${item.kind.toLowerCase()} ${item.id} (${item.status}): ${item.problem}`,
        id: item.id,
      });
    }
    return { concertId: id, ok: discrepancies.length === 0, figures: f, discrepancies };
  });
}

/** One concert, for its organizer. */
export async function reconcileConcert(concertId: string, organizerId: string) {
  await requireOwnConcert(concertId, organizerId);
  const [report] = await reconcile(concertId);
  return report;
}

/**
 * Every concert, for operators (cron secret). Returns only the concerts with problems.
 * shortcut: one pass over all concerts; page by concert id once there are tens of thousands.
 */
export async function reconcileAll() {
  const reports = await reconcile(null);
  const failing = reports.filter((r) => !r.ok);
  return { ok: failing.length === 0, concertsChecked: reports.length, failing };
}
