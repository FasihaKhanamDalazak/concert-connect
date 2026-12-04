"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatCountdown, secondsLeft } from "@/lib/hold";
import { api, ApiError, serverNow, type ApiResponse } from "@/lib/api";
import { bookingRef, groupBookings, type MyBooking } from "@/lib/bookings";
import { errorText, showDay, showMonth } from "./concert-bits";
import kit from "./ui/kit.module.css";
import styles from "./MyBookings.module.css";

type MyHold = ApiResponse<"HoldListResponse">["holds"][number];

type State =
  | { kind: "loading" }
  | { kind: "login" }
  | { kind: "error"; error: ApiError }
  // nowMs is taken when the list loads (server clock), so render stays pure.
  // holds is null when only that list failed: bookings still show, with a note.
  | { kind: "ready"; bookings: MyBooking[]; holds: MyHold[] | null; nowMs: number };

export function MyBookings() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let current = true;
    Promise.all([
      api<ApiResponse<"BookingListResponse">>("/api/bookings"),
      api<ApiResponse<"HoldListResponse">>("/api/holds").then(
        (r) => r.holds,
        (error: ApiError) => {
          if (error.code === "UNAUTHORIZED") throw error;
          return null;
        },
      ),
    ])
      .then(
        ([{ bookings }, holds]) =>
          current && setState({ kind: "ready", bookings, holds, nowMs: serverNow() }),
      )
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
      <div className={styles.list} role="status">
        <span className="visually-hidden">Loading your bookings</span>
        {[0, 1].map((i) => (
          <div key={i} className={`${kit.skeleton} ${styles.skeleton}`} aria-hidden="true" />
        ))}
      </div>
    );
  }
  if (state.kind === "login") {
    return (
      <div className={kit.empty}>
        <strong>Log in to see your bookings</strong>
        <Link href={`/login?next=${encodeURIComponent("/my-bookings")}`} className={kit.primary}>
          Log in
        </Link>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div role="alert" className={kit.note}>
        <p>{errorText(state.error, "Your bookings")}</p>
        <button type="button" onClick={reload} className={kit.secondary}>
          Try again
        </button>
      </div>
    );
  }

  const { upcoming, past, cancelled } = groupBookings(state.bookings, state.nowMs);

  const row = (b: MyBooking, kind: "upcoming" | "past" | "cancelled") => (
    <li key={b.id} className={styles.ticket} data-kind={kind}>
      <time dateTime={b.concert.startsAt} className={styles.date}>
        <span className={styles.day}>{showDay(b.concert.startsAt)}</span>
        <span className={styles.month}>{showMonth(b.concert.startsAt)}</span>
      </time>
      <div className={styles.info}>
        <p className={styles.artist}>
          <Link href={`/concerts/${b.concert.id}`}>{b.concert.artistName}</Link>
        </p>
        <p className={styles.meta}>{b.concert.title}</p>
        <p className={styles.meta}>
          {new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(
            new Date(b.concert.startsAt),
          )}
          <br />
          {b.concert.venueName}, {b.concert.city}
        </p>
      </div>
      <div className={styles.side}>
        <p className={styles.count}>
          {b.quantity} {b.quantity === 1 ? "ticket" : "tickets"}
        </p>
        <p className={styles.ref}>
          Ref <strong title={b.id}>{bookingRef(b.id)}</strong>
        </p>
        {kind === "upcoming" &&
          (asking === b.id ? (
            <div className={styles.ask} role="group" aria-label="Confirm cancelling">
              <p>Cancel these tickets? They go back on sale straight away.</p>
              <div className={styles.askButtons}>
                <button
                  type="button"
                  onClick={() => cancel(b)}
                  disabled={pending === b.id}
                  className={kit.danger}
                >
                  {pending === b.id ? "Cancelling…" : "Yes, cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => setAsking(null)}
                  disabled={pending === b.id}
                  className={kit.quiet}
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
              className={kit.quiet}
            >
              Cancel booking
            </button>
          ))}
        {rowError?.id === b.id && (
          <p role="alert" className={kit.fieldError}>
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

      {state.holds === null && (
        <p role="alert" className={`${kit.alert} ${styles.held}`}>
          Tickets waiting to be confirmed could not be loaded.{" "}
          <button type="button" onClick={reload} className={kit.quiet}>
            Try again
          </button>
        </p>
      )}

      {state.holds !== null && state.holds.length > 0 && (
        <section aria-labelledby="held-tickets" className={styles.held}>
          <h2 id="held-tickets" className={kit.sectionTitle}>
            Waiting for you to confirm
          </h2>
          <ol className={styles.list}>
            {state.holds.map((h) => (
              <HeldRow key={h.id} hold={h} />
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="upcoming-tickets">
        <h2 id="upcoming-tickets" className={kit.sectionTitle}>
          Upcoming
        </h2>
        {upcoming.length ? (
          <ol className={styles.list}>{upcoming.map((b) => row(b, "upcoming"))}</ol>
        ) : (
          <div className={kit.empty}>
            <strong>No upcoming shows yet</strong>
            <p>When you book tickets, they show up here.</p>
            <Link href="/concerts" className={kit.primary}>
              Find a concert
            </Link>
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past-tickets" className={kit.section}>
          <h2 id="past-tickets" className={kit.sectionTitle}>
            Past
          </h2>
          <ol className={styles.list}>{past.map((b) => row(b, "past"))}</ol>
        </section>
      )}

      {cancelled.length > 0 && (
        <section aria-labelledby="cancelled-tickets" className={kit.section}>
          <h2 id="cancelled-tickets" className={kit.sectionTitle}>
            Cancelled
          </h2>
          <ol className={styles.list}>{cancelled.map((b) => row(b, "cancelled"))}</ol>
        </section>
      )}
    </>
  );
}

/** A hold that still counts: its own countdown, and a link back to confirm it. */
function HeldRow({ hold }: { hold: MyHold }) {
  const [left, setLeft] = useState(() => secondsLeft(hold.expiresAt, serverNow()));
  useEffect(() => {
    const t = setInterval(() => setLeft(secondsLeft(hold.expiresAt, serverNow())), 1000);
    return () => clearInterval(t);
  }, [hold.expiresAt]);

  return (
    <li className={styles.ticket} data-kind={left > 0 ? "held" : "cancelled"}>
      <time dateTime={hold.concert.startsAt} className={styles.date}>
        <span className={styles.day}>{showDay(hold.concert.startsAt)}</span>
        <span className={styles.month}>{showMonth(hold.concert.startsAt)}</span>
      </time>
      <div className={styles.info}>
        <p className={styles.artist}>
          <Link href={`/concerts/${hold.concert.id}`}>{hold.concert.artistName}</Link>
        </p>
        <p className={styles.meta}>{hold.concert.title}</p>
        <p className={styles.meta}>
          {hold.concert.venueName}, {hold.concert.city}
        </p>
      </div>
      <div className={styles.side}>
        <p className={styles.count}>
          {hold.quantity} {hold.quantity === 1 ? "ticket" : "tickets"}
        </p>
        {left > 0 ? (
          <>
            <p className={styles.ref}>
              <strong>{formatCountdown(left)}</strong> left
            </p>
            <Link href={`/holds/${hold.id}`} className={kit.primary}>
              Confirm
            </Link>
          </>
        ) : (
          <p className={styles.ref}>Time ran out</p>
        )}
      </div>
    </li>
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
