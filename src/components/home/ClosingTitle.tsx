"use client";

import type { CSSProperties } from "react";
import { StrokeText } from "../ui/StrokeText";
import styles from "./Closing.module.css";

const GOLD = "#5b74ff";
// The display face at its condensed width, as elsewhere on the page.
const DISPLAY: CSSProperties = { fontStretch: "70%" };
const VOICE: CSSProperties = { fontStyle: "italic" };

/** The closing headline: each line's outline is drawn in gold, then filled, as it scrolls in. */
export function ClosingTitle() {
  return (
    <h2 id="closing-title" className={styles.title}>
      <span className="visually-hidden">The right ticket. The right time. Every time.</span>
      <StrokeText
        decorative
        trigger="scroll"
        text="THE RIGHT TICKET."
        fontFamily="var(--font-display)"
        textStyle={DISPLAY}
        fontWeight={800}
        letterSpacing={-1}
        fontSize={120}
        strokeColor={GOLD}
        strokeWidth={1.6}
        drawDuration={1.4}
        stagger={0.04}
      />
      <StrokeText
        decorative
        trigger="scroll"
        delay={0.3}
        text="THE RIGHT TIME."
        fontFamily="var(--font-display)"
        textStyle={DISPLAY}
        fontWeight={800}
        letterSpacing={-1}
        fontSize={120}
        strokeColor={GOLD}
        strokeWidth={1.6}
        drawDuration={1.4}
        stagger={0.04}
      />
      <StrokeText
        decorative
        trigger="scroll"
        delay={0.7}
        className={styles.voiceLine}
        text="Every time."
        fontFamily="var(--font-voice)"
        textStyle={VOICE}
        fontWeight={400}
        letterSpacing={-1}
        fontSize={120}
        strokeColor={GOLD}
        fillColor={GOLD}
        strokeWidth={1.4}
        drawDuration={1.6}
        stagger={0.06}
      />
    </h2>
  );
}
