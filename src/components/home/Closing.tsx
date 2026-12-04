import Link from "next/link";
import { ConcertImage } from "../concert-bits";
import { ClosingTitle } from "./ClosingTitle";
import styles from "./Closing.module.css";

export function Closing() {
  return (
    <section id="about" className={styles.section} aria-labelledby="closing-title">
      <ConcertImage src="/images/close.webp" alt="" sizes="100vw" className={styles.img} />
      <div className={styles.wrap}>
        <ClosingTitle />
        <div className={styles.actions}>
          <Link href="/concerts" className={styles.primary}>
            Browse all concerts
          </Link>
          <Link href="/register" className={styles.secondary}>
            Create an account
          </Link>
        </div>
      </div>
    </section>
  );
}
