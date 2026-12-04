import type { ApiResponse } from "./api";

export type MyBooking = ApiResponse<"BookingListResponse">["bookings"][number];

/**
 * Splits bookings for the My bookings page. `nowMs` should be server time (serverNow()), so a
 * wrong browser clock cannot move a show between upcoming and past.
 */
export function groupBookings(bookings: MyBooking[], nowMs: number) {
  const at = (b: MyBooking) => Date.parse(b.concert.startsAt);
  const soonest = (a: MyBooking, b: MyBooking) => at(a) - at(b);
  const latest = (a: MyBooking, b: MyBooking) => at(b) - at(a);
  const live = bookings.filter((b) => b.status === "CONFIRMED");
  return {
    upcoming: live.filter((b) => at(b) > nowMs).sort(soonest),
    past: live.filter((b) => at(b) <= nowMs).sort(latest),
    cancelled: bookings.filter((b) => b.status === "CANCELLED").sort(latest),
  };
}

/** Short, readable booking reference; the full id stays available as a tooltip. */
export const bookingRef = (id: string) => id.slice(0, 8).toUpperCase();
