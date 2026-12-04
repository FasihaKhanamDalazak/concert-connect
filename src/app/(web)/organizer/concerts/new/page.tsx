import type { Metadata } from "next";
import Link from "next/link";
import { ConcertForm } from "@/components/ConcertForm";
import kit from "@/components/ui/kit.module.css";

export const metadata: Metadata = { title: "New concert" };

// Not checked for the organizer role here: the API refuses anyone else, and the form shows why.
export default function NewConcertPage() {
  return (
    <div className={`${kit.page} ${kit.narrow}`}>
      <Link href="/organizer" className={kit.back}>
        ← Your concerts
      </Link>
      <header className={kit.head}>
        <p className={kit.kicker}>Organizer dashboard</p>
        <h1 className={kit.title}>
          New <em>concert</em>
        </h1>
        <p className={kit.lede}>
          Publish to put tickets on sale straight away, or save a draft only you can see.
        </p>
      </header>
      <ConcertForm />
    </div>
  );
}
