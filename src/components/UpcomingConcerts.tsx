"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import styles from "./UpcomingConcerts.module.css";

type State =
  | { kind: "loading" }
  | { kind: "error"; error: ApiError }
  | { kind: "ready"; concerts: Concert[]; total: number };

const PAGE_SIZE = 8;

export function UpcomingConcerts() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api<ApiResponse<"ConcertListResponse">>(`/api/concerts?pageSize=${PAGE_SIZE}`)
      .then((r) => current && setState({ kind: "ready", concerts: r.concerts, total: r.total }))
      .catch((error: ApiError) => current && setState({ kind: "error", error }));
    return () => {
      current = false;
    };
  }, [attempt]);

  const retry = () => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  return (
    <section aria-labelledby="upcoming" className={styles.section}>
      <h2 id="upcoming" className={styles.heading}>
        Coming up
      </h2>

      {state.kind === "loading" && (
        <p role="status" className={styles.note}>
          Loading upcoming concerts…
        </p>
      )}

      {state.kind === "error" && (
        <div role="alert" className={styles.note}>
          <p>{errorText(state.error)}</p>
          <button type="button" onClick={retry} className={styles.retry}>
            Try again
          </button>
        </div>
      )}

      {state.kind === "ready" && state.concerts.length === 0 && (
        <p className={styles.note}>
          No concerts are on sale right now. New shows appear here as soon as organizers publish
          them.
        </p>
      )}

      {state.kind === "ready" && state.concerts.length > 0 && (
        <>
          <ol className={styles.bill}>
            {state.concerts.map((c) => (
              <li key={c.id} className={styles.act}>
                <ShowDate iso={c.startsAt} />
                <div className={styles.who}>
                  <p className={styles.artist}>{c.artistName}</p>
                  <p className={styles.where}>
                    {c.title}
                    <br />
                    {c.venueName}, {c.city}
                  </p>
                </div>
                <TicketsLeft available={c.availableTickets} capacity={c.capacity} />
              </li>
            ))}
          </ol>
          {state.total > state.concerts.length && (
            <p className={styles.note}>
              Showing the next {state.concerts.length} of {state.total} concerts.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function ShowDate({ iso }: { iso: string }) {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const day = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(
    date,
  );
  return (
    <time dateTime={iso} className={styles.when}>
      <span className={styles.day}>{day}</span>
      <span className={styles.time}>{time}</span>
    </time>
  );
}

function TicketsLeft({ available, capacity }: { available: number; capacity: number }) {
  if (available === 0) return <p className={`${styles.left} ${styles.soldOut}`}>Sold out</p>;
  const low = available <= Math.max(10, Math.ceil(capacity * 0.1));
  return (
    <p className={`${styles.left} ${low ? styles.low : ""}`}>
      {low ? `Only ${available} left` : `${available} tickets left`}
    </p>
  );
}

function errorText(error: ApiError) {
  if (error.code === "SERVICE_UNAVAILABLE" || error.code === "RATE_LIMITED") {
    const wait = error.retryAfter ? ` Try again in ${error.retryAfter} seconds.` : "";
    return `Concerts could not be loaded right now.${wait}`;
  }
  if (error.code === "NETWORK_ERROR") return error.message;
  return "Concerts could not be loaded. Try again, and if it keeps failing, come back later.";
}
