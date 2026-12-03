"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, serverNow, type ApiResponse } from "@/lib/api";
import { bookingRef, groupBookings, type MyBooking } from "@/lib/bookings";
import { errorText } from "./UpcomingConcerts";
import styles from "./MyTickets.module.css";

type State =
  | { kind: "loading" }
  | { kind: "login" }
  | { kind: "error"; error: ApiError }
  // nowMs is taken when the list loads (server clock), so render stays pure.
  | { kind: "ready"; bookings: MyBooking[]; nowMs: number };

export function MyTickets() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let current = true;
    api<ApiResponse<"BookingListResponse">>("/api/bookings")
      .then(({ bookings }) => current && setState({ kind: "ready", bookings, nowMs: serverNow() }))
      .catch((error: ApiError) => {
        if (!current) return;
        setState(error.code === "UNAUTHORIZED" ? { kind: "login" } : { kind: "error", error });
      });
    return () => {
      current = false;
    };
  }, [attempt]);

  const reload = () => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  async function cancel(b: MyBooking) {
    setPending(b.id);
    setRowError(null);
    try {
      const { booking } = await api<ApiResponse<"BookingResponse">>(
        `/api/bookings/${b.id}/cancel`,
        { method: "POST" },
      );
      setState((s) =>
        s.kind === "ready"
          ? {
              ...s,
              bookings: s.bookings.map((x) =>
                x.id === b.id ? { ...x, status: booking.status } : x,
              ),
            }
          : s,
      );
      setAnnouncement(`Booking ${bookingRef(b.id)} cancelled. The tickets went back on sale.`);
      setAsking(null);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "BOOKING_ALREADY_CANCELLED") reload();
      else if (e.code === "UNAUTHORIZED") setState({ kind: "login" });
      else setRowError({ id: b.id, message: cancelErrorText(e) });
    } finally {
      setPending(null);
    }
  }

  if (state.kind === "loading") {
    return (
      <p role="status" className={styles.note}>
        Loading your tickets…
      </p>
    );
  }
  if (state.kind === "login") {
    return (
      <p className={styles.note}>
        Log in to see your tickets.{" "}
        <Link href={`/login?next=${encodeURIComponent("/my-tickets")}`}>Log in</Link>
      </p>
    );
  }
  if (state.kind === "error") {
    return (
      <div role="alert" className={styles.note}>
        <p>{errorText(state.error, "Your tickets")}</p>
        <button type="button" onClick={reload} className={styles.danger}>
          Try again
        </button>
      </div>
    );
  }

  const { upcoming, past, cancelled } = groupBookings(state.bookings, state.nowMs);

  const row = (b: MyBooking, canCancel: boolean) => (
    <li key={b.id} className={styles.booking}>
      <div>
        <p className={styles.artist}>
          <Link href={`/concerts/${b.concert.id}`}>{b.concert.artistName}</Link>
        </p>
        <p className={styles.meta}>
          {b.concert.title}
          <br />
          <time dateTime={b.concert.startsAt}>
            {new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(
              new Date(b.concert.startsAt),
            )}
          </time>
          <br />
          {b.concert.venueName}, {b.concert.city}
        </p>
      </div>
      <div className={styles.side}>
        <p className={styles.count}>
          {b.quantity} {b.quantity === 1 ? "ticket" : "tickets"}
        </p>
        <p className={styles.ref}>
          Ref <span title={b.id}>{bookingRef(b.id)}</span>
        </p>
        {canCancel &&
          (asking === b.id ? (
            <div className={styles.ask}>
              <p>Cancel these tickets? They go back on sale straight away.</p>
              <div className={styles.askButtons}>
                <button
                  type="button"
                  onClick={() => cancel(b)}
                  disabled={pending === b.id}
                  className={styles.danger}
                >
                  {pending === b.id ? "Cancelling…" : "Yes, cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => setAsking(null)}
                  disabled={pending === b.id}
                  className={styles.quiet}
                >
                  Keep them
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setRowError(null);
                setAsking(b.id);
              }}
              className={styles.quiet}
            >
              Cancel booking
            </button>
          ))}
        {rowError?.id === b.id && (
          <p role="alert" className={styles.error}>
            {rowError.message}
          </p>
        )}
      </div>
    </li>
  );

  return (
    <>
      <p aria-live="polite" className="visually-hidden">
        {announcement}
      </p>

      <section aria-labelledby="upcoming-tickets" className={styles.group}>
        <h2 id="upcoming-tickets" className={styles.heading}>
          Upcoming
        </h2>
        {upcoming.length ? (
          <ol className={styles.list}>{upcoming.map((b) => row(b, true))}</ol>
        ) : (
          <p className={styles.note}>
            No upcoming tickets. <Link href="/concerts">Find a show</Link>
          </p>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past-tickets" className={styles.group}>
          <h2 id="past-tickets" className={styles.heading}>
            Past
          </h2>
          <ol className={styles.list}>{past.map((b) => row(b, false))}</ol>
        </section>
      )}

      {cancelled.length > 0 && (
        <section aria-labelledby="cancelled-tickets" className={styles.group}>
          <h2 id="cancelled-tickets" className={styles.heading}>
            Cancelled
          </h2>
          <ol className={`${styles.list} ${styles.muted}`}>
            {cancelled.map((b) => row(b, false))}
          </ol>
        </section>
      )}
    </>
  );
}

function cancelErrorText(e: ApiError) {
  switch (e.code) {
    case "CONCERT_UNAVAILABLE":
      return "This concert has already started, so the booking can no longer be cancelled.";
    case "NOT_FOUND":
      return "This booking no longer exists.";
    case "NETWORK_ERROR":
      return e.message;
    default:
      return "The booking could not be cancelled. Try again in a moment.";
  }
}
