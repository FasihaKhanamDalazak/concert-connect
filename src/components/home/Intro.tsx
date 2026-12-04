"use client";

import { useEffect, useRef } from "react";
import styles from "./Intro.module.css";

const LENGTH_MS = 2600;

/**
 * The house lights go down, the name lights up, the curtain lifts. Shown only when the inline
 * script in the root layout set <html data-intro="play"> (home page, once per visit, motion allowed).
 */
export function Intro() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro !== "play") return;
    const finish = () => {
      root.dataset.intro = "done";
      try {
        sessionStorage.setItem("cc-intro", "1");
      } catch {}
    };
    const timer = window.setTimeout(finish, LENGTH_MS);
    const skip = ref.current?.querySelector("button");
    skip?.focus({ preventScroll: true });
    skip?.addEventListener("click", finish);
    return () => {
      window.clearTimeout(timer);
      skip?.removeEventListener("click", finish);
    };
  }, []);

  return (
    <div ref={ref} className={styles.intro} aria-hidden="false">
      <div className={styles.stage}>
        <span className={styles.beam} aria-hidden="true" />
        <p className={styles.name}>
          <span className={styles.word}>Concert</span>
          <span className={`${styles.word} ${styles.gold}`}>Connect</span>
        </p>
        <span className={styles.rule} aria-hidden="true" />
        <p className={styles.line}>The right ticket. The right time.</p>
      </div>
      <button type="button" className={styles.skip}>
        Skip intro
      </button>
    </div>
  );
}
