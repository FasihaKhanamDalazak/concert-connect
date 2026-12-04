import { NextShowTicket } from "./NextShowTicket";
import styles from "./Hero.module.css";

export function Hero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      {/* The spotlight: sweeps in once on load and settles on the ticket. */}
      <span className={styles.beam} aria-hidden="true" />
      <span className={styles.pool} aria-hidden="true" />

      <div className={styles.wrap}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>
            Live in London, New York, Tokyo, Berlin, Mumbai and São Paulo
          </p>
          <h1 id="hero-title" className={styles.title}>
            <span className={styles.line}>Your ticket,</span>
            <span className={`${styles.line} ${styles.voice}`}>held.</span>
          </h1>
          <p className={styles.lede}>
            Choose a show and we set your tickets aside for 10&nbsp;minutes while you decide. No one
            else can take them, and we never sell a ticket that isn&rsquo;t there.
          </p>
          <div className={styles.actions}>
            <a href="#on-sale" className={styles.primary}>
              Find a concert
            </a>
            <a href="#holds" className={styles.secondary}>
              See how holds work
            </a>
          </div>
          <ul className={styles.facts}>
            <li>
              <strong>10 min</strong> holds
            </li>
            <li>
              <strong>Up to 6</strong> tickets
            </li>
            <li>
              <strong>Never</strong> oversold
            </li>
          </ul>
        </div>

        <div className={styles.ticketSlot}>
          <NextShowTicket />
        </div>
      </div>
    </section>
  );
}
