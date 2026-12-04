import type { Metadata } from "next";
import Link from "next/link";
import { ConcertForm } from "@/components/ConcertForm";
import styles from "../../organizer.module.css";

export const metadata: Metadata = { title: "New concert" };

// Not checked for the organizer role here: the API refuses anyone else, and the form shows why.
export default function NewConcertPage() {
  return (
    <>
      <p>
        <Link href="/organizer">← Your concerts</Link>
      </p>
      <h1 className={styles.title}>New concert</h1>
      <div className={styles.narrow}>
        <ConcertForm />
      </div>
    </>
  );
}
