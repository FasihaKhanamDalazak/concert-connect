"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { ConcertImage } from "../concert-bits";
import { useSessionAfterHydration } from "../use-session-after-hydration";
import styles from "./Hero.module.css";

// The gold line cycles through these; the first is what screen readers hear.
const WORDS = ["the night.", "the encore.", "the drop.", "the moment."];

export function Hero() {
  const { data: session } = useSessionAfterHydration();
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <ConcertImage
        src="/images/show-electronic.webp"
        alt=""
        sizes="100vw"
        className={styles.bg}
        priority
      />

      <div className={styles.wrap}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>
            Live in London, New York, Tokyo, Berlin, Mumbai and São Paulo
          </p>
          <h1 id="hero-title" className={styles.title}>
            <span className={styles.line}>Don&rsquo;t miss</span>
            <span className={`${styles.line} ${styles.voice}`}>
              <span className="visually-hidden">{WORDS[0]}</span>
              <span className={styles.rotator} aria-hidden="true">
                {WORDS.map((word, i) => (
                  <span key={word} className={styles.word} style={{ "--i": i } as CSSProperties}>
                    {word}
                  </span>
                ))}
              </span>
            </span>
          </h1>
          <p className={styles.lede}>
            Pick a show and your tickets are saved for 2&nbsp;minutes while you decide. No one else
            can take them, and we never sell a ticket that isn&rsquo;t there.
          </p>
          <div className={styles.actions}>
            <a href="#on-sale" className={styles.primary}>
              Find a concert
            </a>
            {session ? (
              <Link href="/my-bookings" className={styles.secondary}>
                My bookings
              </Link>
            ) : (
              <Link href="/register" className={styles.secondary}>
                Sign up
              </Link>
            )}
          </div>
          <ul className={styles.facts}>
            <li>
              <strong>2 min</strong> to decide
            </li>
            <li>
              <strong>Live</strong> ticket counts
            </li>
            <li>
              <strong>Never</strong> oversold
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
