"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, serverNow, type ApiResponse, type Concert } from "@/lib/api";
import { ConcertImage, showWhen, takenShare, ticketsLeft } from "../concert-bits";
import styles from "./Hero.module.css";

type State = { kind: "loading" } | { kind: "none" } | { kind: "ready"; concert: Concert };

/** Days, hours, minutes and seconds until `iso`, on the server's clock. */
function untilParts(iso: string, now: number) {
  const s = Math.max(0, Math.floor((Date.parse(iso) - now) / 1000));
  return [
    [Math.floor(s / 86400), "days"],
    [Math.floor((s % 86400) / 3600), "hrs"],
    [Math.floor((s % 3600) / 60), "min"],
    [s % 60, "sec"],
  ] as const;
}

/** The soonest show with tickets left, as a real ticket under the hero's spotlight. */
export function NextShowTicket() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let current = true;
    api<ApiResponse<"ConcertListResponse">>("/api/concerts?pageSize=6")
      .then(({ concerts }) => {
        if (!current) return;
        const next = concerts.find((c) => c.availableTickets > 0) ?? concerts[0];
        setState(next ? { kind: "ready", concert: next } : { kind: "none" });
      })
      .catch(() => current && setState({ kind: "none" }));
    const tick = () => setNow(serverNow());
    const timer = window.setInterval(tick, 1000);
    const first = window.setTimeout(tick, 0);
    return () => {
      current = false;
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, []);

  if (state.kind === "loading") {
    return (
      <div className={styles.ticket} data-loading="true" role="status">
        <span className="visually-hidden">Loading the next show</span>
        <div className={styles.photo} />
        <div className={styles.body}>
          <span className={styles.skeleton} />
          <span className={styles.skeleton} data-short="true" />
        </div>
      </div>
    );
  }

  if (state.kind === "none") {
    return (
      <div className={styles.ticket}>
        <div className={styles.body}>
          <p className={styles.kicker}>Coming soon</p>
          <p className={styles.artist}>New shows are on their way</p>
          <p className={styles.meta}>Concerts are announced here first.</p>
        </div>
        <div className={styles.stub}>
          <Link href="/concerts" className={styles.stubLink}>
            Browse concerts <Arrow />
          </Link>
        </div>
      </div>
    );
  }

  const c = state.concert;
  const left = ticketsLeft(c);

  return (
    <article className={styles.ticket} aria-labelledby="next-show">
      <div className={styles.photo}>
        {c.imageUrl ? (
          <ConcertImage
            src={c.imageUrl}
            alt=""
            sizes="(max-width: 860px) 92vw, 34vw"
            className={styles.img}
            priority
          />
        ) : (
          <span className={styles.poster} aria-hidden="true">
            {c.artistName}
          </span>
        )}
        <span className={styles.badge}>
          <span className={styles.dot} aria-hidden="true" /> Next on stage
        </span>
      </div>

      <div className={styles.body}>
        <h2 id="next-show" className={styles.artist}>
          {c.artistName}
        </h2>
        <p className={styles.meta}>
          {c.title} · {c.venueName}, {c.city}
        </p>
        <p className={styles.when}>{showWhen(c.startsAt)}</p>

        <div className={styles.count} aria-label="Time until the show starts">
          {untilParts(c.startsAt, now ?? Date.parse(c.startsAt)).map(([n, unit]) => (
            <span key={unit} className={styles.unit}>
              <span className={styles.num}>{now === null ? "--" : String(n).padStart(2, "0")}</span>
              <span className={styles.unitName}>{unit}</span>
            </span>
          ))}
        </div>

        <div className={styles.avail}>
          <span className={styles.bar} aria-hidden="true">
            <span style={{ transform: `scaleX(${takenShare(c)})` }} />
          </span>
          <span data-tone={left.tone}>{left.label}</span>
        </div>
      </div>

      <div className={styles.stub}>
        <Link href={`/concerts/${c.id}`} className={styles.stubLink}>
          {left.tone === "out" ? "See the show" : "Hold tickets"} <Arrow />
        </Link>
      </div>
    </article>
  );
}

export function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className="arrow">
      <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
