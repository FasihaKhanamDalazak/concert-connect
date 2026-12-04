import Link from "next/link";
import { ConcertImage } from "../concert-bits";
import styles from "./Closing.module.css";

export function Closing() {
  return (
    <section className={styles.section} aria-labelledby="closing-title">
      <ConcertImage src="/images/close.webp" alt="" sizes="100vw" className={styles.img} />
      <div className={styles.wrap}>
        <h2 id="closing-title" className={styles.title}>
          <span>The right ticket.</span>
          <span>The right time.</span>
          <em>Every time.</em>
        </h2>
        <div className={styles.actions}>
          <Link href="/concerts" className={styles.primary}>
            Browse all concerts
          </Link>
          <Link href="/register" className={styles.secondary}>
            Create a free account
          </Link>
        </div>
      </div>
    </section>
  );
}
