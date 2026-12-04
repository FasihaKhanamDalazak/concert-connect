"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { api, ApiError, serverNow, type ApiResponse, type Concert } from "@/lib/api";
import { bookingRef } from "@/lib/bookings";
import { confirmKeyFor, formatCountdown, secondsLeft } from "@/lib/hold";
import { ConcertImage, errorText } from "./concert-bits";
import kit from "./ui/kit.module.css";
import styles from "./HoldPage.module.css";

// Fans see a hold as "your saved tickets"; the word "hold" stays in the code and the API.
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
      else setActionError("Your tickets could not be released. Try again in a moment.");
    } finally {
      setPending(null);
    }
  }

  if (state.kind === "loading") {
    return (
      <div className={styles.page} role="status">
        <span className="visually-hidden">Loading your tickets</span>
        <div className={`${kit.skeleton} ${styles.skeleton}`} aria-hidden="true" />
      </div>
    );
  }
  if (state.kind === "login") {
    return (
      <div className={styles.page}>
        <div className={kit.empty}>
          <strong>Log in to see your tickets</strong>
          <Link href={`/login?next=${encodeURIComponent(`/holds/${id}`)}`} className={kit.primary}>
            Log in
          </Link>
        </div>
      </div>
    );
  }
  if (state.kind === "notFound") {
    return (
      <div className={styles.page}>
        <div className={kit.empty}>
          <strong>Tickets not found</strong>
          <p>This page does not exist or belongs to another account.</p>
          <Link href="/concerts" className={kit.secondary}>
            See all concerts
          </Link>
        </div>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className={styles.page}>
        <div role="alert" className={kit.note}>
          <p>{errorText(state.error, "Your tickets")}</p>
          <button type="button" onClick={reload} className={kit.secondary}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const { hold, concert: c, bookingId } = state;
  const concertHref = `/concerts/${c.id}`;
  const tickets = `${hold.quantity} ${hold.quantity === 1 ? "ticket" : "tickets"}`;
  const stub = <Stub concert={c} tickets={tickets} reference={bookingId} />;

  if (hold.status === "CONFIRMED") {
    return (
      <div className={styles.page}>
        <title>Booking confirmed | Concert Connect</title>
        <section className={styles.panel} aria-labelledby="hold-title">
          <span className={styles.check} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28">
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <p className={kit.kicker}>Booking confirmed</p>
          <h1 id="hold-title" className={kit.title}>
            You&rsquo;re <em>going</em>
          </h1>
          <p className={kit.lede}>{tickets}, booked. See you there.</p>
          {stub}
          <div className={kit.actions}>
            <Link href="/my-bookings" className={kit.primary}>
              See my bookings
            </Link>
            <Link href="/concerts" className={kit.quiet}>
              Find another show
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (hold.status !== "ACTIVE") {
    const released = hold.status === "CANCELLED";
    return (
      <div className={styles.page}>
        <title>{`${released ? "Tickets released" : "Time ran out"} | Concert Connect`}</title>
        <section className={styles.panel} aria-labelledby="hold-title">
          <p className={kit.kicker}>{released ? "Released" : "Not confirmed in time"}</p>
          <h1 id="hold-title" className={kit.title}>
            {released ? (
              <>
                Tickets <em>released</em>
              </>
            ) : (
              <>
                Time <em>ran out</em>
              </>
            )}
          </h1>
          <p className={kit.lede}>
            {released
              ? `The ${tickets} went back on sale.`
              : `The ${tickets} were not confirmed in time, so they went back on sale. If any are left, you can try again.`}
          </p>
          {stub}
          <div className={kit.actions}>
            <Link href={concertHref} className={kit.primary}>
              Back to the concert
            </Link>
            <Link href="/concerts" className={kit.quiet}>
              See all concerts
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <ActiveHold
      key={hold.id}
      hold={hold}
      tickets={tickets}
      stub={stub}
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
  stub: ReactNode;
  pending: "confirm" | "cancel" | null;
  actionError: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onExpired: () => void;
}) {
  const { hold, pending, onExpired } = props;
  const [left, setLeft] = useState(() => secondsLeft(hold.expiresAt, serverNow()));
  const total = Math.max(1, (Date.parse(hold.expiresAt) - Date.parse(hold.createdAt)) / 1000);

  useEffect(() => {
    const timer = setInterval(() => {
      const s = secondsLeft(hold.expiresAt, serverNow());
      setLeft(s);
      // Display only: the server expires the hold on its own clock whatever this page shows.
      if (s === 0) onExpired();
    }, 250);
    return () => clearInterval(timer);
  }, [hold.expiresAt, onExpired]);

  const urgent = left <= 30;
  return (
    <div className={styles.page}>
      <title>{`${formatCountdown(left)} left to confirm | Concert Connect`}</title>
      <section className={styles.panel} aria-labelledby="hold-title">
        <p className={kit.kicker}>Almost there</p>
        <h1 id="hold-title" className={kit.title}>
          Your tickets are <em>saved</em>
        </h1>
        <p className={kit.lede}>
          {props.tickets}, set aside just for you. Confirm before the timer runs out, or they go
          back on sale.
        </p>

        <div className={styles.timer} data-urgent={urgent}>
          <span className={styles.timerLabel}>Time left to confirm</span>
          <span role="timer" className={styles.clock}>
            {formatCountdown(left)}
          </span>
          <span className={styles.drain} aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.min(1, left / total)})` }} />
          </span>
        </div>
        {/* Announced once when it changes, not every second. */}
        <p aria-live="polite" className="visually-hidden">
          {urgent ? "Less than 30 seconds left to confirm your tickets." : ""}
        </p>

        {props.stub}

        {props.actionError && (
          <p role="alert" className={kit.alert}>
            {props.actionError}
          </p>
        )}

        <div className={kit.actions}>
          <button
            type="button"
            onClick={props.onConfirm}
            disabled={pending !== null}
            className={kit.primary}
          >
            {pending === "confirm" ? "Confirming…" : "Confirm booking"}
          </button>
          <button
            type="button"
            onClick={props.onCancel}
            disabled={pending !== null}
            className={kit.quiet}
          >
            {pending === "cancel" ? "Releasing…" : "Release tickets"}
          </button>
        </div>
      </section>
    </div>
  );
}

/** The ticket itself: photo, show, date, venue and how many. */
function Stub({
  concert: c,
  tickets,
  reference,
}: {
  concert: Concert;
  tickets: string;
  reference: string | null;
}) {
  return (
    <div className={styles.stub}>
      <div className={styles.stubPhoto}>
        {c.imageUrl ? (
          <ConcertImage src={c.imageUrl} alt="" sizes="9rem" className={styles.stubImg} />
        ) : (
          <span className={styles.stubPoster} aria-hidden="true">
            {c.artistName.slice(0, 1)}
          </span>
        )}
      </div>
      <div className={styles.stubInfo}>
        <p className={styles.stubArtist}>{c.artistName}</p>
        <p className={styles.stubMeta}>{c.title}</p>
        <p className={styles.stubMeta}>
          <time dateTime={c.startsAt}>
            {new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(
              new Date(c.startsAt),
            )}
          </time>
        </p>
        <p className={styles.stubMeta}>
          {c.venueName}, {c.city}
        </p>
      </div>
      <div className={styles.stubSide}>
        <span className={styles.stubCount}>{tickets}</span>
        {reference && (
          <span className={styles.stubRef}>
            Ref <strong title={reference}>{bookingRef(reference)}</strong>
          </span>
        )}
      </div>
    </div>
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
      return "These tickets are no longer saved for you.";
    default:
      // Includes network errors and 5xx: the request may or may not have gone through.
      return "We could not confirm whether your booking went through. Press Confirm again: it is safe, and you will not be booked twice.";
  }
}
