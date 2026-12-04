"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { ConcertImage, errorText, takenShare, ticketsLeft } from "./concert-bits";
import { TicketPicker } from "./TicketPicker";
import kit from "./ui/kit.module.css";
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
      <div role="status">
        <span className="visually-hidden">Loading concert</span>
        <div className={`${kit.skeleton} ${styles.bannerSkeleton}`} aria-hidden="true" />
      </div>
    );
  }

  if (state.kind === "notFound") {
    return (
      <div className={kit.page}>
        <div className={kit.empty}>
          <strong>Concert not found</strong>
          <p>This concert does not exist or is no longer listed.</p>
          <Link href="/concerts" className={kit.secondary}>
            See all concerts
          </Link>
        </div>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className={kit.page}>
        <div role="alert" className={kit.note}>
          <p>{errorText(state.error, "This concert")}</p>
          <button
            type="button"
            onClick={() => {
              setState({ kind: "loading" });
              setAttempt((n) => n + 1);
            }}
            className={kit.secondary}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const { concert: c, availability: a } = state;
  const startsAt = new Date(c.startsAt);
  const day = new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(startsAt);
  const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(startsAt);
  const asOf = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" }).format(new Date(a.asOf));

  return (
    <article>
      <title>{`${c.artistName}: ${c.title} | Concert Connect`}</title>

      <header className={styles.banner}>
        {c.imageUrl ? (
          <ConcertImage src={c.imageUrl} alt="" sizes="100vw" className={styles.photo} priority />
        ) : (
          <span className={styles.posterBg} aria-hidden="true" />
        )}
        <div className={styles.bannerInner}>
          <Link href="/concerts" className={kit.back}>
            ← All concerts
          </Link>
          <h1 className={styles.artist}>{c.artistName}</h1>
          <p className={styles.show}>{c.title}</p>
        </div>
      </header>

      <div className={styles.body}>
        <div className={styles.main}>
          <dl className={styles.facts}>
            <div>
              <dt>Date</dt>
              <dd>
                <time dateTime={c.startsAt}>{day}</time>
              </dd>
            </div>
            <div>
              <dt>Doors</dt>
              <dd>{time}</dd>
            </div>
            <div>
              <dt>Venue</dt>
              <dd>
                {c.venueName}, {c.city}
              </dd>
            </div>
          </dl>

          {c.description && (
            <section aria-labelledby="about-show" className={styles.about}>
              <h2 id="about-show" className={kit.sectionTitle}>
                About the show
              </h2>
              <p>{c.description}</p>
            </section>
          )}
        </div>

        <aside aria-labelledby="tickets" className={styles.tickets}>
          <h2 id="tickets" className={kit.sectionTitle}>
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
              Updated at {asOf}, and every {REFRESH_MS / 1000} seconds while this page is open.
              Tickets are only yours once you press the button and we save them for you.
            </p>
          )}
        </aside>
      </div>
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
  if (availability.status === "CANCELLED") {
    return <p className={styles.closed}>This concert has been cancelled.</p>;
  }
  if (availability.status === "DRAFT") {
    return <p className={styles.closed}>Draft: only you can see this page until you publish it.</p>;
  }
  // The database clock (asOf), not the browser's, decides whether the show has started.
  if (startsAt <= new Date(availability.asOf)) {
    return <p className={styles.closed}>This concert has already taken place.</p>;
  }
  const figures = {
    startsAt: concert.startsAt,
    availableTickets: availability.availableTickets,
    capacity: availability.capacity,
  };
  const left = ticketsLeft(figures);
  return (
    <>
      <div className={styles.count} aria-live="polite" data-tone={left.tone}>
        <span className={styles.left}>{left.label}</span>
        <span className={styles.of}>of {availability.capacity.toLocaleString()}</span>
      </div>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ transform: `scaleX(${takenShare(figures)})` }} />
      </span>
      {availability.availableTickets > 0 && (
        <TicketPicker
          concertId={concert.id}
          available={availability.availableTickets}
          onAvailable={onAvailable}
        />
      )}
    </>
  );
}
