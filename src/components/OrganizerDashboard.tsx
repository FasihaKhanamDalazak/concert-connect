"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { errorText, ShowDate } from "./UpcomingConcerts";
import styles from "./Organizer.module.css";

// shortcut: shows the first 50 concerts (the API's max page); add paging when an organizer has more.
const PAGE_SIZE = 50;

type State =
  | { kind: "loading" }
  | { kind: "login" }
  | { kind: "forbidden" }
  | { kind: "error"; error: ApiError }
  | { kind: "ready"; concerts: Concert[]; total: number };

export function OrganizerDashboard() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api<ApiResponse<"ConcertListResponse">>(`/api/organizer/concerts?pageSize=${PAGE_SIZE}`)
      .then(({ concerts, total }) => current && setState({ kind: "ready", concerts, total }))
      .catch((error: ApiError) => current && setState(accessState(error)));
    return () => {
      current = false;
    };
  }, [attempt]);

  if (state.kind !== "ready") {
    return (
      <AccessNote
        state={state}
        next="/organizer"
        onRetry={() => {
          setState({ kind: "loading" });
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  return (
    <>
      <p className={styles.toolbar}>
        <Link href="/organizer/concerts/new" className={styles.primary}>
          New concert
        </Link>
      </p>
      {state.concerts.length === 0 ? (
        <p className={styles.note}>
          You have no concerts yet. Create one to start selling tickets.
        </p>
      ) : (
        <ol className={styles.list}>
          {state.concerts.map((c) => {
            // Stored figure: holds that ran out count until the sweeper or next sale releases them.
            const reserved = c.capacity - c.availableTickets;
            return (
              <li key={c.id} className={styles.row}>
                <ShowDate iso={c.startsAt} />
                <div>
                  <p className={styles.artist}>
                    <Link href={`/organizer/concerts/${c.id}`} className={styles.link}>
                      {c.artistName}
                    </Link>
                  </p>
                  <p className={styles.meta}>
                    {c.title} · {c.venueName}, {c.city}
                  </p>
                </div>
                <div className={styles.side}>
                  <StatusBadge status={c.status} />
                  <p className={styles.figure}>
                    {reserved} / {c.capacity} sold or held
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {state.total > state.concerts.length && (
        <p className={styles.note}>
          Showing the latest {state.concerts.length} of {state.total} concerts.
        </p>
      )}
    </>
  );
}

const STATUS_TEXT: Record<Concert["status"], string> = {
  DRAFT: "Draft",
  PUBLISHED: "On sale",
  CANCELLED: "Cancelled",
};

export function StatusBadge({ status }: { status: Concert["status"] }) {
  return <span className={`${styles.badge} ${styles[status]}`}>{STATUS_TEXT[status]}</span>;
}

type AccessProblem = Exclude<State, { kind: "ready" }>;

export function accessState(error: ApiError): AccessProblem {
  if (error.code === "UNAUTHORIZED") return { kind: "login" };
  if (error.code === "FORBIDDEN") return { kind: "forbidden" };
  return { kind: "error", error };
}

/** Loading, logged out, not an organizer, or failed: the same note for every organizer page. */
export function AccessNote({
  state,
  next,
  onRetry,
  what = "Your concerts",
  forbidden,
}: {
  state: AccessProblem;
  next: string;
  onRetry: () => void;
  what?: string;
  /** Replaces the "organizers only" note, e.g. for another organizer's concert. */
  forbidden?: string;
}) {
  switch (state.kind) {
    case "loading":
      return (
        <p role="status" className={styles.note}>
          Loading…
        </p>
      );
    case "login":
      return (
        <p className={styles.note}>
          Log in with an organizer account to manage concerts.{" "}
          <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
        </p>
      );
    case "forbidden":
      if (forbidden) return <p className={styles.note}>{forbidden}</p>;
      return (
        <p className={styles.note}>
          This area is for concert organizers. <Link href="/concerts">Browse concerts</Link>{" "}
          instead.
        </p>
      );
    case "error":
      return (
        <div role="alert" className={styles.note}>
          <p>{errorText(state.error, what)}</p>
          <button type="button" onClick={onRetry} className={styles.secondary}>
            Try again
          </button>
        </div>
      );
  }
}
