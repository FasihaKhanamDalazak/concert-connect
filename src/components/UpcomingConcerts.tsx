"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { concertsHref } from "@/lib/concerts-query";
import styles from "./UpcomingConcerts.module.css";

type State =
  | { kind: "loading" }
  | { kind: "error"; error: ApiError }
  | { kind: "ready"; concerts: Concert[]; total: number };

type Props = {
  /** Visible heading; leave out when the page's own h1 already names the list. */
  heading?: string;
  city?: string;
  page?: number;
  pageSize?: number;
  /** Full list with previous/next links; otherwise a preview that links to /concerts. */
  paged?: boolean;
};

// Pages give this a `key` per city/page, so a new query starts from a fresh loading state.
export function UpcomingConcerts({ heading, city = "", page = 1, pageSize = 8, paged }: Props) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const q = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (city) q.set("city", city);
    api<ApiResponse<"ConcertListResponse">>(`/api/concerts?${q}`)
      .then((r) => current && setState({ kind: "ready", concerts: r.concerts, total: r.total }))
      .catch((error: ApiError) => current && setState({ kind: "error", error }));
    return () => {
      current = false;
    };
  }, [city, page, pageSize, attempt]);

  const retry = () => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  const pages = state.kind === "ready" ? Math.ceil(state.total / pageSize) : 0;

  return (
    <section
      aria-labelledby={heading ? "upcoming" : undefined}
      aria-label={heading ? undefined : "Concerts"}
      className={styles.section}
    >
      {heading && (
        <h2 id="upcoming" className={styles.heading}>
          {heading}
        </h2>
      )}

      {state.kind === "loading" && (
        <p role="status" className={styles.note}>
          Loading concerts…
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
          {state.total > 0 ? (
            <>
              There are no concerts on this page.{" "}
              <Link href={concertsHref({ city })}>Go to the first page</Link>
            </>
          ) : city ? (
            <>
              No upcoming concerts in {city}. <Link href="/concerts">See every city</Link>
            </>
          ) : (
            "No concerts are on sale right now. New shows appear here as soon as organizers publish them."
          )}
        </p>
      )}

      {state.kind === "ready" && state.concerts.length > 0 && (
        <>
          <ol className={styles.bill}>
            {state.concerts.map((c) => (
              <li key={c.id} className={styles.act}>
                <ShowDate iso={c.startsAt} />
                <div className={styles.who}>
                  <p className={styles.artist}>
                    {/* The link covers the whole row (see .link::after). */}
                    <Link href={`/concerts/${c.id}`} className={styles.link}>
                      {c.artistName}
                    </Link>
                  </p>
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

          {!paged && state.total > state.concerts.length && (
            <p className={styles.note}>
              <Link href="/concerts">See all {state.total} upcoming concerts</Link>
            </p>
          )}

          {paged && pages > 1 && (
            <nav aria-label="Pages" className={styles.pager}>
              {page > 1 ? (
                <Link href={concertsHref({ city, page: page - 1 })}>Previous</Link>
              ) : (
                <span />
              )}
              <span className={styles.pageOf}>
                Page {page} of {pages}
              </span>
              {page < pages ? (
                <Link href={concertsHref({ city, page: page + 1 })}>Next</Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </section>
  );
}

export function ShowDate({ iso, className }: { iso: string; className?: string }) {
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
    <time dateTime={iso} className={`${styles.when} ${className ?? ""}`}>
      <span className={styles.day}>{day}</span>
      <span className={styles.time}>{time}</span>
    </time>
  );
}

export function TicketsLeft({ available, capacity }: { available: number; capacity: number }) {
  if (available === 0) return <p className={`${styles.left} ${styles.soldOut}`}>Sold out</p>;
  const low = available <= Math.max(10, Math.ceil(capacity * 0.1));
  return (
    <p className={`${styles.left} ${low ? styles.low : ""}`}>
      {low ? `Only ${available} left` : `${available} tickets left`}
    </p>
  );
}

export function errorText(error: ApiError, what = "Concerts") {
  if (error.code === "SERVICE_UNAVAILABLE" || error.code === "RATE_LIMITED") {
    const wait = error.retryAfter ? ` Try again in ${error.retryAfter} seconds.` : "";
    return `${what} could not be loaded right now.${wait}`;
  }
  if (error.code === "NETWORK_ERROR") return error.message;
  return `${what} could not be loaded. Try again, and if it keeps failing, come back later.`;
}
