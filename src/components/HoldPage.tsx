"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { api, ApiError, serverNow, type ApiResponse, type Concert } from "@/lib/api";
import { bookingRef } from "@/lib/bookings";
import { confirmKeyFor, formatCountdown, secondsLeft } from "@/lib/hold";
import { errorText } from "./UpcomingConcerts";
import styles from "./HoldPage.module.css";

type Hold = ApiResponse<"HoldResponse">["hold"];

type State =
  | { kind: "loading" }
  | { kind: "login" }
  | { kind: "notFound" }
  | { kind: "error"; error: ApiError }
  | { kind: "ready"; hold: Hold; concert: Concert; bookingId: string | null };

export function HoldPage({ id }: { id: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<"confirm" | "cancel" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const holdPath = `/api/holds/${encodeURIComponent(id)}`;

  useEffect(() => {
    let current = true;
    (async () => {
      const { hold } = await api<ApiResponse<"HoldResponse">>(holdPath);
      const [{ concert }, bookingId] = await Promise.all([
        api<ApiResponse<"ConcertResponse">>(`/api/concerts/${hold.concertId}`),
        hold.status === "CONFIRMED" ? findBookingId(hold.id) : null,
      ]);
      if (current) setState({ kind: "ready", hold, concert, bookingId });
    })().catch((error: ApiError) => {
      if (!current) return;
      if (error.code === "UNAUTHORIZED") setState({ kind: "login" });
      else if (error.code === "NOT_FOUND") setState({ kind: "notFound" });
      else setState({ kind: "error", error });
    });
    return () => {
      current = false;
    };
  }, [holdPath, attempt]);

  const reload = () => {
    setActionError(null);
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  const setStatus = (status: Hold["status"], bookingId: string | null = null) =>
    setState((s) => (s.kind === "ready" ? { ...s, hold: { ...s.hold, status }, bookingId } : s));

  async function confirm() {
    setPending("confirm");
    setActionError(null);
    try {
      const { booking } = await api<ApiResponse<"BookingResponse">>(`${holdPath}/confirm`, {
        method: "POST",
        // Same key on every attempt for this hold: a retry returns the original booking.
        headers: { "Idempotency-Key": confirmKeyFor(id) },
      });
      setStatus("CONFIRMED", booking.id);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "HOLD_EXPIRED") setStatus("EXPIRED");
      else if (e.code === "HOLD_NOT_ACTIVE") reload();
      else if (e.code === "UNAUTHORIZED") setState({ kind: "login" });
      else setActionError(confirmErrorText(e));
    } finally {
      setPending(null);
    }
  }

  async function cancel() {
    setPending("cancel");
    setActionError(null);
    try {
      await api(`${holdPath}/cancel`, { method: "POST" });
      setStatus("CANCELLED");
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "HOLD_EXPIRED") setStatus("EXPIRED");
      else if (e.code === "HOLD_NOT_ACTIVE") reload();
      else if (e.code === "UNAUTHORIZED") setState({ kind: "login" });
      else setActionError("The hold could not be cancelled. Try again in a moment.");
    } finally {
      setPending(null);
    }
  }

  if (state.kind === "loading") {
    return (
      <p role="status" className={styles.note}>
        Loading your hold…
      </p>
    );
  }
  if (state.kind === "login") {
    return (
      <p className={styles.note}>
        Log in to see this hold.{" "}
        <Link href={`/login?next=${encodeURIComponent(`/holds/${id}`)}`}>Log in</Link>
      </p>
    );
  }
  if (state.kind === "notFound") {
    return (
      <div className={styles.note}>
        <h1 className={styles.title}>Hold not found</h1>
        <p>
          This hold does not exist or belongs to another account.{" "}
          <Link href="/concerts">See all concerts</Link>
        </p>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div role="alert" className={styles.note}>
        <p>{errorText(state.error, "Your hold")}</p>
        <button type="button" onClick={reload} className={styles.primary}>
          Try again
        </button>
      </div>
    );
  }

  const { hold, concert: c, bookingId } = state;
  const concertHref = `/concerts/${c.id}`;
  const tickets = `${hold.quantity} ${hold.quantity === 1 ? "ticket" : "tickets"}`;
  const summary = (
    <p className={styles.summary}>
      <span className={styles.artist}>{c.artistName}</span>
      {c.title}
      <br />
      <time dateTime={c.startsAt}>
        {new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(
          new Date(c.startsAt),
        )}
      </time>
      <br />
      {c.venueName}, {c.city}
    </p>
  );

  if (hold.status === "CONFIRMED") {
    return (
      <section className={styles.panel}>
        <title>Booking confirmed | SlotSync</title>
        <h1 className={styles.title}>You&rsquo;re going</h1>
        <p className={styles.lede}>
          {tickets}, booked.
          {bookingId && (
            <>
              {" "}
              Booking reference{" "}
              <strong className={styles.ref} title={bookingId}>
                {bookingRef(bookingId)}
              </strong>
              .
            </>
          )}
        </p>
        {summary}
        <p className={styles.after}>
          <Link href="/my-tickets">See it in My tickets</Link> or{" "}
          <Link href="/concerts">find another show</Link>.
        </p>
      </section>
    );
  }

  if (hold.status !== "ACTIVE") {
    return (
      <section className={styles.panel}>
        <title>Hold ended | SlotSync</title>
        <h1 className={styles.title}>
          {hold.status === "CANCELLED" ? "Hold cancelled" : "Your hold ran out"}
        </h1>
        <p className={styles.lede}>
          {hold.status === "CANCELLED"
            ? `The ${tickets} went back on sale.`
            : `The ${tickets} were not confirmed in time, so they went back on sale.`}
        </p>
        {summary}
        <p className={styles.after}>
          <Link href={concertHref}>Back to the concert</Link>
        </p>
      </section>
    );
  }

  return (
    <ActiveHold
      key={hold.id}
      hold={hold}
      tickets={tickets}
      summary={summary}
      concertHref={concertHref}
      pending={pending}
      actionError={actionError}
      onConfirm={confirm}
      onCancel={cancel}
      onExpired={() => setStatus("EXPIRED")}
    />
  );
}

function ActiveHold(props: {
  hold: Hold;
  tickets: string;
  summary: ReactNode;
  concertHref: string;
  pending: "confirm" | "cancel" | null;
  actionError: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onExpired: () => void;
}) {
  const { hold, pending, onExpired } = props;
  const [left, setLeft] = useState(() => secondsLeft(hold.expiresAt, serverNow()));

  useEffect(() => {
    const timer = setInterval(() => {
      const s = secondsLeft(hold.expiresAt, serverNow());
      setLeft(s);
      // Display only: the server expires the hold on its own clock whatever this page shows.
      if (s === 0) onExpired();
    }, 250);
    return () => clearInterval(timer);
  }, [hold.expiresAt, onExpired]);

  const urgent = left <= 60;
  return (
    <section className={styles.panel}>
      <title>{`${formatCountdown(left)} left to confirm | SlotSync`}</title>
      <h1 className={styles.title}>Your tickets are held</h1>
      <p className={styles.lede}>
        {props.tickets}, set aside for you. Confirm before the timer runs out, or they go back on
        sale.
      </p>
      {props.summary}

      <div className={`${styles.timer} ${urgent ? styles.urgent : ""}`}>
        <span className={styles.timerLabel}>Time left to confirm</span>
        <span role="timer" className={styles.clock}>
          {formatCountdown(left)}
        </span>
      </div>
      {/* Announced once when it changes, not every second. */}
      <p aria-live="polite" className="visually-hidden">
        {urgent ? "Less than a minute left to confirm your tickets." : ""}
      </p>

      {props.actionError && (
        <p role="alert" className={styles.error}>
          {props.actionError}
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          onClick={props.onConfirm}
          disabled={pending !== null}
          className={styles.primary}
        >
          {pending === "confirm" ? "Confirming…" : "Confirm booking"}
        </button>
        <button
          type="button"
          onClick={props.onCancel}
          disabled={pending !== null}
          className={styles.secondary}
        >
          {pending === "cancel" ? "Cancelling…" : "Cancel hold"}
        </button>
      </div>
    </section>
  );
}

async function findBookingId(holdId: string) {
  const { bookings } = await api<ApiResponse<"BookingListResponse">>("/api/bookings");
  return bookings.find((b) => b.holdId === holdId)?.id ?? null;
}

function confirmErrorText(e: ApiError) {
  switch (e.code) {
    case "CONCERT_CANCELLED":
      return "This concert has been cancelled, so the booking cannot be made.";
    case "CONCERT_UNAVAILABLE":
      return "This concert has already started, so the booking cannot be made.";
    case "NOT_FOUND":
      return "This hold no longer exists.";
    default:
      // Includes network errors and 5xx: the request may or may not have gone through.
      return "We could not confirm whether your booking went through. Press Confirm again: it is safe, and you will not be booked twice.";
  }
}
