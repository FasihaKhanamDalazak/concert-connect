import { describe, expect, it } from "vitest";
import { bookingRef, groupBookings, type MyBooking } from "@/lib/bookings";

const booking = (id: string, startsAt: string, status: MyBooking["status"] = "CONFIRMED") =>
  ({ id, status, concert: { startsAt } }) as MyBooking;

const NOW = Date.parse("2026-06-01T12:00:00Z");

describe("groupBookings", () => {
  it("splits by status and server time, soonest upcoming and latest past first", () => {
    const g = groupBookings(
      [
        booking("later", "2026-08-01T20:00:00Z"),
        booking("old", "2026-01-01T20:00:00Z"),
        booking("soon", "2026-06-02T20:00:00Z"),
        booking("recent", "2026-05-30T20:00:00Z"),
        booking("dropped-future", "2026-07-01T20:00:00Z", "CANCELLED"),
        booking("dropped-past", "2026-02-01T20:00:00Z", "CANCELLED"),
      ],
      NOW,
    );
    const ids = (list: MyBooking[]) => list.map((b) => b.id);
    expect(ids(g.upcoming)).toEqual(["soon", "later"]);
    expect(ids(g.past)).toEqual(["recent", "old"]);
    expect(ids(g.cancelled)).toEqual(["dropped-future", "dropped-past"]);
  });

  it("counts a show starting right now as past (it can no longer be cancelled)", () => {
    const g = groupBookings([booking("now", "2026-06-01T12:00:00Z")], NOW);
    expect(g.upcoming).toEqual([]);
    expect(g.past).toHaveLength(1);
  });
});

describe("bookingRef", () => {
  it("is the first 8 characters, upper-cased", () => {
    expect(bookingRef("5bc65272-7147-4fe2-bb13-de42d19b14a2")).toBe("5BC65272");
  });
});
