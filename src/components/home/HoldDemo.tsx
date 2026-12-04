"use client";

import { useEffect, useState } from "react";
import { formatCountdown } from "@/lib/hold";
import styles from "./HoldDemo.module.css";

const STEPS = [
  {
    title: "Pick your tickets",
    text: "Choose how many you need. They come off sale the moment you ask, so the count you see is real.",
  },
  {
    title: "They're saved for you",
    text: "For two minutes no one else can buy them, however many people are trying at once.",
  },
  {
    title: "Confirm, or let them go",
    text: "Confirm and you are booked. Let the timer run out and they go back on sale for the next fan.",
  },
];

const PHASE_MS = 4000;
const HOLD_SECONDS = 120;

export function HoldDemo() {
  const [phase, setPhase] = useState(0);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  // The steps take turns; the hold's clock runs while step two is on.
  useEffect(() => {
    if (paused) return;
    const next = window.setTimeout(() => setPhase((p) => (p + 1) % STEPS.length), PHASE_MS);
    return () => window.clearTimeout(next);
  }, [phase, paused]);

  useEffect(() => {
    if (phase !== 1 || paused) return;
    const tick = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(tick);
  }, [phase, paused]);

  const pick = (i: number) => {
    setPhase(i);
    setPaused(true);
  };

  const left = HOLD_SECONDS - (elapsed % HOLD_SECONDS);

  return (
    <section id="how-it-works" className={styles.section} aria-labelledby="holds-title">
      <div className={styles.wrap}>
        <div className={styles.copy}>
          <p className={styles.kicker}>How it works</p>
          <h2 id="holds-title" className={styles.title}>
            Two minutes that are <em>yours</em>
          </h2>
          <ol className={styles.steps}>
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <button
                  type="button"
                  className={styles.step}
                  aria-pressed={phase === i}
                  onClick={() => pick(i)}
                >
                  <span className={styles.stepNo} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>
                    <span className={styles.stepTitle}>{step.title}</span>
                    <span className={styles.stepText}>{step.text}</span>
                  </span>
                  <span
                    className={styles.progress}
                    data-running={phase === i && !paused}
                    aria-hidden="true"
                    key={`${phase}-${paused}`}
                  />
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className={styles.pause}
            aria-pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? "Play the walkthrough" : "Pause the walkthrough"}
          </button>
        </div>

        {/* A picture of the hold screen, not a working one. */}
        <div
          className={styles.device}
          role="img"
          aria-label={`Example booking screen: ${STEPS[phase].title}`}
        >
          <div className={styles.screen} aria-hidden="true">
            <div className={styles.show}>
              <span className={styles.showArt} />
              <span>
                <span className={styles.showName}>Velvet Static</span>
                <span className={styles.showMeta}>The Foundry, London</span>
              </span>
            </div>

            <div className={styles.panel} data-on={phase === 0}>
              <p className={styles.label}>Tickets</p>
              <div className={styles.stepper}>
                <span className={styles.round}>−</span>
                <span className={styles.qty}>2</span>
                <span className={styles.round}>+</span>
              </div>
              <span className={styles.cta}>Hold 2 tickets</span>
            </div>

            <div className={styles.panel} data-on={phase === 1}>
              <p className={styles.label}>Held for you</p>
              <div className={styles.ring}>
                <svg viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r="52" className={styles.track} />
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    className={styles.fill}
                    style={{ strokeDashoffset: 327 * (1 - left / HOLD_SECONDS) }}
                  />
                </svg>
                <span className={styles.time}>{formatCountdown(left)}</span>
              </div>
              <span className={styles.cta}>Confirm booking</span>
            </div>

            <div className={styles.panel} data-on={phase === 2}>
              <span className={styles.check}>
                <svg viewBox="0 0 24 24" width="30" height="30">
                  <path
                    d="M5 12.5l4.5 4.5L19 7.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  />
                </svg>
              </span>
              <p className={styles.going}>You&rsquo;re going</p>
              <p className={styles.ref}>2 tickets · Ref 7K2Q9XWD</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
