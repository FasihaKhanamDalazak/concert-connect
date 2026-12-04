import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import kit from "@/components/ui/kit.module.css";
import styles from "./not-found.module.css";

export default function NotFound() {
  return (
    <main className={styles.page}>
      <Link href="/" className={styles.brand} aria-label="Concert Connect, home">
        <Wordmark />
      </Link>
      <div className={styles.body}>
        <p className={kit.kicker}>Error 404</p>
        <h1 className={kit.title}>
          Wrong <em>venue</em>
        </h1>
        <p className={kit.lede}>This page does not exist. The show is still on, though.</p>
        <div className={kit.actions}>
          <Link href="/concerts" className={kit.primary}>
            Find a concert
          </Link>
          <Link href="/" className={kit.quiet}>
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
