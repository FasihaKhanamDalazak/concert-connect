import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { UpcomingConcerts } from "@/components/UpcomingConcerts";
import { parseConcertsQuery } from "@/lib/concerts-query";
import styles from "./concerts.module.css";

export const metadata: Metadata = { title: "Concerts" };

const PAGE_SIZE = 12;

export default function ConcertsPage({ searchParams }: PageProps<"/concerts">) {
  return (
    <>
      <h1 className={styles.title}>Concerts</h1>
      {/* ?city=&page= are per request; the heading stays in the prerendered shell. */}
      <Suspense>
        <ConcertList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ConcertList({ searchParams }: Pick<PageProps<"/concerts">, "searchParams">) {
  const { city, page } = parseConcertsQuery(await searchParams);
  return (
    <>
      {/* A plain GET form: the filter lives in the URL, so it can be shared and works without JS. */}
      <form action="/concerts" role="search" className={styles.filter}>
        <label htmlFor="city" className={styles.label}>
          City
        </label>
        <input
          id="city"
          name="city"
          defaultValue={city}
          maxLength={100}
          placeholder="Any city"
          className={styles.input}
        />
        <button type="submit" className={styles.button}>
          Show concerts
        </button>
        {city && <Link href="/concerts">Clear</Link>}
      </form>
      <UpcomingConcerts
        key={`${city}|${page}`}
        city={city}
        page={page}
        pageSize={PAGE_SIZE}
        paged
      />
    </>
  );
}
