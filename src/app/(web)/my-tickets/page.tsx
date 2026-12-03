import type { Metadata } from "next";
import { MyTickets } from "@/components/MyTickets";
import styles from "./my-tickets.module.css";

export const metadata: Metadata = { title: "My tickets" };

export default function MyTicketsPage() {
  return (
    <>
      <h1 className={styles.title}>My tickets</h1>
      <MyTickets />
    </>
  );
}
