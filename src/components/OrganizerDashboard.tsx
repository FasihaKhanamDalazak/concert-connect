"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { errorText, showDay, showMonth, takenShare } from "./concert-bits";
import kit from "./ui/kit.module.css";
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

  const onSale = state.concerts.filter((c) => c.status === "PUBLISHED").length;
  const sold = state.concerts.reduce((n, c) => n + (c.capacity - c.availableTickets), 0);

  return (
    <>
      <div className={styles.toolbarTop}>
        <dl className={styles.summary}>
          <div>
            <dt>Concerts</dt>
            <dd>{state.total}</dd>
          </div>
          <div>
            <dt>On sale</dt>
            <dd>{onSale}</dd>
          </div>
          <div>
            <dt>Tickets sold or reserved</dt>
            <dd>{sold.toLocaleString()}</dd>
          </div>
        </dl>
        <Link href="/organizer/concerts/new" className={kit.primary}>
          New concert
        </Link>
      </div>

      {state.concerts.length === 0 ? (
        <div className={kit.empty}>
          <strong>No concerts yet</strong>
          <p>Create your first concert to start selling tickets.</p>
          <Link href="/organizer/concerts/new" className={kit.primary}>
            Create a concert
          </Link>
        </div>
      ) : (
        <ol className={styles.list}>
          {state.concerts.map((c) => {
            // Stored figure: holds that ran out count until the sweeper or next sale releases them.
            const reserved = c.capacity - c.availableTickets;
            return (
              <li key={c.id} className={styles.row}>
                <time dateTime={c.startsAt} className={styles.date}>
                  <span className={styles.day}>{showDay(c.startsAt)}</span>
                  <span className={styles.month}>{showMonth(c.startsAt)}</span>
                </time>
                <div className={styles.rowInfo}>
                  <p className={styles.artist}>
                    {/* The link covers the whole row (see .link::after). */}
                    <Link href={`/organizer/concerts/${c.id}`} className={styles.link}>
                      {c.artistName}
                    </Link>
                  </p>
                  <p className={styles.meta}>
                    {c.title} · {c.venueName}, {c.city}
                  </p>
                </div>
                <div className={styles.rowSide}>
                  <StatusBadge status={c.status} />
                  <p className={styles.figure}>
                    {reserved.toLocaleString()} / {c.capacity.toLocaleString()} sold or reserved
                  </p>
                  <span className={styles.bar} aria-hidden="true">
                    <span style={{ transform: `scaleX(${takenShare(c)})` }} />
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {state.total > state.concerts.length && (
        <p className={kit.note}>
          Showing the latest {state.concerts.length} of {state.total} concerts.
        </p>
      )}
    </>
  );
}

const STATUS: Record<Concert["status"], { text: string; tone: string }> = {
  DRAFT: { text: "Draft", tone: "draft" },
  PUBLISHED: { text: "On sale", tone: "live" },
  CANCELLED: { text: "Cancelled", tone: "off" },
};

export function StatusBadge({ status }: { status: Concert["status"] }) {
  return (
    <span className={kit.badge} data-tone={STATUS[status].tone}>
      {STATUS[status].text}
    </span>
  );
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
        <div className={styles.list} role="status">
          <span className="visually-hidden">Loading</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className={`${kit.skeleton} ${styles.skeleton}`} aria-hidden="true" />
          ))}
        </div>
      );
    case "login":
      return (
        <div className={kit.empty}>
          <strong>Log in to manage concerts</strong>
          <p>Use an organizer account.</p>
          <Link href={`/login?next=${encodeURIComponent(next)}`} className={kit.primary}>
            Log in
          </Link>
        </div>
      );
    case "forbidden":
      return (
        <div className={kit.empty}>
          <strong>{forbidden ? "No access" : "Organizers only"}</strong>
          <p>{forbidden ?? "This area is for concert organizers."}</p>
          <Link href="/concerts" className={kit.secondary}>
            Browse concerts
          </Link>
        </div>
      );
    case "error":
      return (
        <div role="alert" className={kit.note}>
          <p>{errorText(state.error, what)}</p>
          <button type="button" onClick={onRetry} className={kit.secondary}>
            Try again
          </button>
        </div>
      );
  }
}
