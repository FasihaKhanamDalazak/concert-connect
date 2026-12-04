import type { Metadata } from "next";
import { MyBookings } from "@/components/MyBookings";
import kit from "@/components/ui/kit.module.css";

export const metadata: Metadata = { title: "My bookings" };

export default function MyBookingsPage() {
  return (
    <div className={`${kit.page} ${kit.narrow}`}>
      <header className={kit.head}>
        <p className={kit.kicker}>Your account</p>
        <h1 className={kit.title}>
          My <em>bookings</em>
        </h1>
      </header>
      <MyBookings />
    </div>
  );
}
