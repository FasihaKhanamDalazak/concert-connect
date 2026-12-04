import type { Metadata } from "next";
import { OrganizerDashboard } from "@/components/OrganizerDashboard";
import kit from "@/components/ui/kit.module.css";

export const metadata: Metadata = { title: "Your concerts" };

export default function OrganizerPage() {
  return (
    <div className={kit.page}>
      <header className={kit.head}>
        <p className={kit.kicker}>Organizer dashboard</p>
        <h1 className={kit.title}>
          Your <em>concerts</em>
        </h1>
      </header>
      <OrganizerDashboard />
    </div>
  );
}
