"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type ApiError, type ApiResponse, type Concert } from "@/lib/api";
import {
  ConcertImage,
  showDay,
  showMonth,
  showWhen,
  takenShare,
  ticketsLeft,
} from "../concert-bits";
import styles from "./OnSale.module.css";

type State =
  | { kind: "loading" }
  | { kind: "error"; error: ApiError }
  | { kind: "ready"; concerts: Concert[]; total: number };

const SHOWN = 5;

export function OnSale() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api<ApiResponse<"ConcertListResponse">>(`/api/concerts?pageSize=${SHOWN}`)
      .then((r) => current && setState({ kind: "ready", concerts: r.concerts, total: r.total }))
      .catch((error: ApiError) => current && setState({ kind: "error", error }));
    return () => {
      current = false;
    };
  }, [attempt]);

  return (
    <section id="on-sale" className={styles.section} aria-labelledby="on-sale-title">
      <div className={styles.wrap}>
        <header className={styles.head}>
          <div>
            <p className={styles.kicker}>On sale now</p>
            <h2 id="on-sale-title" className={styles.title}>
              <span>Shows worth</span> <em>leaving the house</em> for
            </h2>
          </div>
          {state.kind === "ready" && state.total > 0 && (
            <Link href="/concerts" className={styles.all}>
              All {state.total} concerts <Arrow />
            </Link>
          )}
        </header>

        {state.kind === "loading" && (
          <div className={styles.grid} role="status">
            <span className="visually-hidden">Loading concerts</span>
            {Array.from({ length: SHOWN }, (_, i) => (
              <div key={i} className={styles.card} data-skeleton="true" aria-hidden="true">
                <div className={styles.photo} />
              </div>
            ))}
          </div>
        )}

        {state.kind === "error" && (
          <div role="alert" className={styles.note}>
            <p>We couldn&rsquo;t load the concerts. {state.error.message}</p>
            <button
              type="button"
              className={styles.retry}
              onClick={() => {
                setState({ kind: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}

        {state.kind === "ready" && state.concerts.length === 0 && (
          <p className={styles.note}>
            No concerts are on sale right now. New shows land here first.
          </p>
        )}

        {state.kind === "ready" && state.concerts.length > 0 && (
          <ul className={styles.grid}>
            {state.concerts.map((c, i) => (
              <li key={c.id} className={styles.item} data-feature={i === 0}>
                <ConcertCard concert={c} feature={i === 0} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function ConcertCard({ concert: c, feature }: { concert: Concert; feature: boolean }) {
  const left = ticketsLeft(c);
  return (
    <Link href={`/concerts/${c.id}`} className={styles.card} data-tone={left.tone}>
      <div className={styles.photo}>
        {c.imageUrl ? (
          <ConcertImage
            src={c.imageUrl}
            alt=""
            sizes={feature ? "(max-width: 700px) 92vw, 50vw" : "(max-width: 700px) 92vw, 25vw"}
            className={styles.img}
          />
        ) : (
          <span className={styles.poster} aria-hidden="true">
            {c.artistName}
          </span>
        )}
        <span className={styles.date} aria-hidden="true">
          <span className={styles.day}>{showDay(c.startsAt)}</span>
          <span className={styles.month}>{showMonth(c.startsAt)}</span>
        </span>
        <span className={styles.status}>{left.label}</span>
      </div>
      <div className={styles.info}>
        <h3 className={styles.artist}>{c.artistName}</h3>
        <p className={styles.meta}>{c.title}</p>
        <p className={styles.meta}>
          <span className="visually-hidden">{showWhen(c.startsAt)}, </span>
          {c.venueName}, {c.city}
        </p>
        <span className={styles.bar} aria-hidden="true">
          <span style={{ transform: `scaleX(${takenShare(c)})` }} />
        </span>
      </div>
    </Link>
  );
}

export function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className="arrow">
      <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
