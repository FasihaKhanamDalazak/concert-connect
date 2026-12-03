import { UpcomingConcerts } from "@/components/UpcomingConcerts";
import styles from "./page.module.css";

export default function HomePage() {
  return (
    <>
      <section className={styles.intro}>
        <h1 className={styles.title}>Find a show. Hold your seats.</h1>
        <p className={styles.lede}>
          Choose your tickets and they are set aside for you while you confirm. No one else can take
          them in the meantime, and if you change your mind they go straight back on sale.
        </p>
      </section>
      <UpcomingConcerts heading="Coming up" />
    </>
  );
}
