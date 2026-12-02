import { expect } from "vitest";
import { db } from "./db";

/**
 * Asserts both inventory invariants for a concert, straight from the database:
 *   availableTickets = capacity - ACTIVE hold qty - CONFIRMED booking qty
 *   availableTickets = capacity + SUM(ledger quantity)
 */
export async function expectInventoryConsistent(concertId: string) {
  const [row] = await db().$queryRaw<
    { capacity: number; available: number; active: number; confirmed: number; ledger: number }[]
  >`
    SELECT c.capacity, c."availableTickets" AS available,
      (SELECT COALESCE(SUM(quantity), 0)::int FROM "Hold"
        WHERE "concertId" = c.id AND status = 'ACTIVE') AS active,
      (SELECT COALESCE(SUM(quantity), 0)::int FROM "Booking"
        WHERE "concertId" = c.id AND status = 'CONFIRMED') AS confirmed,
      (SELECT COALESCE(SUM(quantity), 0)::int FROM "InventoryLedger"
        WHERE "concertId" = c.id) AS ledger
    FROM "Concert" c WHERE c.id = ${concertId}::uuid`;

  expect(row.available).toBeGreaterThanOrEqual(0);
  expect(row.active + row.confirmed).toBeLessThanOrEqual(row.capacity); // G1: no overselling
  expect(row.available).toBe(row.capacity - row.active - row.confirmed);
  expect(row.available).toBe(row.capacity + row.ledger);
  return row;
}
