"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { HoldTickets } from "./HoldTickets";
import { errorText, TicketsLeft } from "./UpcomingConcerts";
import styles from "./ConcertDetails.module.css";

type Availability = ApiResponse<"AvailabilityResponse">["availability"];

type State =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "error"; error: ApiError }
  | { kind: "ready"; concert: Concert; availability: Availability };

// shortcut: polling, not push; fine for a guide figure, switch to SSE if counts must be live.
const REFRESH_MS = 15_000;

export function ConcertDetails({ id }: { id: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    Promise.all([
      api<ApiResponse<"ConcertResponse">>(`/api/concerts/${encodeURIComponent(id)}`),
      api<ApiResponse<"AvailabilityResponse">>(
        `/api/concerts/${encodeURIComponent(id)}/availability`,
      ),
    ])
      .then(
        ([c, a]) =>
          current && setState({ kind: "ready", concert: c.concert, availability: a.availability }),
      )
      .catch(
        (error: ApiError) =>
          current &&
          setState(error.code === "NOT_FOUND" ? { kind: "notFound" } : { kind: "error", error }),
      );
    return () => {
      current = false;
    };
  }, [id, attempt]);

  const ready = state.kind === "ready";
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      api<ApiResponse<"AvailabilityResponse">>(
        `/api/concerts/${encodeURIComponent(id)}/availability`,
      )
        .then(({ availability }) =>
          setState((s) => (s.kind === "ready" ? { ...s, availability } : s)),
        )
        // A failed refresh keeps the last figure; its "as of" time shows how old it is.
        .catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [id, ready]);

  if (state.kind === "loading") {
    return (
      <p role="status" className={styles.note}>
        Loading concert…
      </p>
    );
  }

  if (state.kind === "notFound") {
    return (
      <div className={styles.note}>
        <h1 className={styles.missing}>Concert not found</h1>
        <p>
          This concert does not exist or is not listed.{" "}
          <Link href="/concerts">See all concerts</Link>
        </p>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div role="alert" className={styles.note}>
        <p>{errorText(state.error, "This concert")}</p>
        <button
          type="button"
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
          className={styles.retry}
        >
          Try again
        </button>
      </div>
    );
  }

  const { concert: c, availability: a } = state;
  const startsAt = new Date(c.startsAt);
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(
    startsAt,
  );
  const asOf = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" }).format(new Date(a.asOf));

  return (
    <article className={styles.concert}>
      <title>{`${c.artistName}: ${c.title} | SlotSync`}</title>

      <header className={styles.head}>
        <p className={styles.back}>
          <Link href="/concerts">All concerts</Link>
        </p>
        <h1 className={styles.artist}>{c.artistName}</h1>
        <p className={styles.show}>{c.title}</p>
      </header>

      {c.imageUrl && (
        // Organizer-supplied URLs on any host: next/image would need every host allowlisted.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.imageUrl} alt="" className={styles.image} />
      )}

      <dl className={styles.facts}>
        <div>
          <dt>When</dt>
          <dd>
            <time dateTime={c.startsAt}>{when}</time>
          </dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>
            {c.venueName}, {c.city}
          </dd>
        </div>
      </dl>

      <section aria-labelledby="tickets" className={styles.tickets}>
        <h2 id="tickets" className={styles.ticketsHeading}>
          Tickets
        </h2>
        <TicketsStatus
          concert={c}
          availability={a}
          startsAt={startsAt}
          onAvailable={(availableTickets) =>
            setState((s) =>
              s.kind === "ready"
                ? { ...s, availability: { ...s.availability, availableTickets } }
                : s,
            )
          }
        />
        {a.status === "PUBLISHED" && (
          <p className={styles.small}>
            Checked at {asOf}, and again every {REFRESH_MS / 1000} seconds while this page is open.
            This is a guide: tickets are only yours once they are held for you, and the hold is
            decided when you press the button.
          </p>
        )}
      </section>

      {c.description && (
        <section aria-label="About this concert" className={styles.description}>
          {c.description}
        </section>
      )}
    </article>
  );
}

function TicketsStatus({
  concert,
  availability,
  startsAt,
  onAvailable,
}: {
  concert: Concert;
  availability: Availability;
  startsAt: Date;
  onAvailable: (available: number) => void;
}) {
  if (availability.status === "CANCELLED") return <p>This concert has been cancelled.</p>;
  if (availability.status === "DRAFT") {
    return <p>Draft: only you can see this page until you publish it.</p>;
  }
  // The database clock (asOf), not the browser's, decides whether the show has started.
  if (startsAt <= new Date(availability.asOf)) return <p>This concert has already taken place.</p>;
  return (
    <>
      <div className={styles.count} aria-live="polite">
        <TicketsLeft available={availability.availableTickets} capacity={concert.capacity} />
        <span className={styles.small}>of {availability.capacity}</span>
      </div>
      {availability.availableTickets > 0 && (
        <HoldTickets
          concertId={concert.id}
          available={availability.availableTickets}
          onAvailable={onAvailable}
        />
      )}
    </>
  );
}
