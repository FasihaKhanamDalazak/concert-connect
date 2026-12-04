import styles from "./Wordmark.module.css";

/** The Concert Connect mark: two linked rings (two people, one show) beside the name. */
export function Wordmark({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span className={styles.wordmark} data-size={size}>
      <svg aria-hidden="true" viewBox="0 0 32 20" className={styles.mark}>
        <circle cx="10" cy="10" r="7.5" />
        <circle cx="22" cy="10" r="7.5" />
      </svg>
      <span>
        Concert<span className={styles.light}>Connect</span>
      </span>
    </span>
  );
}
