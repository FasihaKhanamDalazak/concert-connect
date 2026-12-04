import type { Metadata } from "next";
import { OrganizerDashboard } from "@/components/OrganizerDashboard";
import styles from "./organizer.module.css";

export const metadata: Metadata = { title: "Your concerts" };

export default function OrganizerPage() {
  return (
    <>
      <h1 className={styles.title}>Your concerts</h1>
      <OrganizerDashboard />
    </>
  );
}
