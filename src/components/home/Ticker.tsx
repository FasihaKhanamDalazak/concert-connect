"use client";

import { useState } from "react";
import styles from "./Ticker.module.css";

const ITEMS = [
  "London",
  "Tickets saved for 2 minutes",
  "New York",
  "No overselling, ever",
  "Tokyo",
  "Book as many as are left",
  "Berlin",
  "Cancel any time before the show",
  "Mumbai",
  "Live availability",
  "São Paulo",
  "Booked once, never twice",
];

export function Ticker() {
  const [paused, setPaused] = useState(false);
  const row = (hidden: boolean) => (
    <ul className={styles.row} aria-hidden={hidden || undefined}>
      {ITEMS.map((item, i) => (
        <li key={item} data-city={i % 2 === 0}>
          {item}
        </li>
      ))}
    </ul>
  );

  return (
    <section className={styles.ticker} aria-label="Cities and promises" data-paused={paused}>
      <div className={styles.track}>
        {row(false)}
        {row(true)}
      </div>
      <button
        type="button"
        className={styles.pause}
        aria-pressed={paused}
        onClick={() => setPaused((p) => !p)}
      >
        <span className="visually-hidden">{paused ? "Play the ticker" : "Pause the ticker"}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16">
          {paused ? (
            <path d="M8 5v14l11-7z" fill="currentColor" />
          ) : (
            <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
          )}
        </svg>
      </button>
    </section>
  );
}
