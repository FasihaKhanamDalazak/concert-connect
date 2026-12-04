import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConcertList } from "@/components/ConcertList";
import kit from "@/components/ui/kit.module.css";
import { concertsHref, parseConcertsQuery } from "@/lib/concerts-query";
import styles from "./concerts.module.css";

export const metadata: Metadata = { title: "Concerts" };

const PAGE_SIZE = 12;
const CITIES = ["London", "New York", "Tokyo", "Berlin", "Mumbai", "São Paulo"];

export default function ConcertsPage({ searchParams }: PageProps<"/concerts">) {
  return (
    <div className={kit.page}>
      <header className={kit.head}>
        <p className={kit.kicker}>On sale now</p>
        <h1 className={kit.title}>
          Find your <em>next show</em>
        </h1>
        <p className={kit.lede}>
          Every concert on sale, soonest first. Pick one and your tickets are saved for 2 minutes
          while you decide.
        </p>
      </header>
      {/* ?city=&page= are per request; the heading stays in the prerendered shell. */}
      <Suspense>
        <Listing searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Listing({ searchParams }: Pick<PageProps<"/concerts">, "searchParams">) {
  const { city, page } = parseConcertsQuery(await searchParams);
  const picked = city.toLowerCase();
  return (
    <>
      <div className={styles.filters}>
        {/* A plain GET form: the filter lives in the URL, so it can be shared and works without JS. */}
        <form action="/concerts" role="search" className={styles.search}>
          <label htmlFor="concert-search-city" className="visually-hidden">
            City
          </label>
          <input
            id="concert-search-city"
            name="city"
            defaultValue={city}
            maxLength={100}
            placeholder="Search by city"
            className={kit.input}
          />
          <button type="submit" className={kit.primary}>
            Search
          </button>
        </form>
        <ul className={styles.cities} aria-label="Popular cities">
          <li>
            <Link href="/concerts" className={styles.chip} aria-current={!city || undefined}>
              All cities
            </Link>
          </li>
          {CITIES.map((name) => (
            <li key={name}>
              <Link
                href={concertsHref({ city: name })}
                className={styles.chip}
                aria-current={picked === name.toLowerCase() || undefined}
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <ConcertList key={`${city}|${page}`} city={city} page={page} pageSize={PAGE_SIZE} />
    </>
  );
}
