"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { concertsHref } from "@/lib/concerts-query";
import { errorText } from "./concert-bits";
import { ConcertCard } from "./home/OnSale";
import kit from "./ui/kit.module.css";
import styles from "./ConcertList.module.css";

type State =
  | { kind: "loading" }
  | { kind: "error"; error: ApiError }
  | { kind: "ready"; concerts: Concert[]; total: number };

// The page gives this a `key` per city/page, so a new query starts from a fresh loading state.
export function ConcertList({
  city,
  page,
  pageSize,
}: {
  city: string;
  page: number;
  pageSize: number;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const q = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (city) q.set("city", city);
    api<ApiResponse<"ConcertListResponse">>(`/api/concerts?${q}`)
      .then((r) => current && setState({ kind: "ready", concerts: r.concerts, total: r.total }))
      .catch((error: ApiError) => current && setState({ kind: "error", error }));
    return () => {
      current = false;
    };
  }, [city, page, pageSize, attempt]);

  if (state.kind === "loading") {
    return (
      <div className={styles.grid} role="status">
        <span className="visually-hidden">Loading concerts</span>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`${kit.skeleton} ${styles.skeleton}`} aria-hidden="true" />
        ))}
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div role="alert" className={kit.note}>
        <p>{errorText(state.error)}</p>
        <button
          type="button"
          className={kit.secondary}
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  if (state.concerts.length === 0) {
    return (
      <div className={kit.empty}>
        {state.total > 0 ? (
          <>
            <strong>Nothing on this page</strong>
            <Link href={concertsHref({ city })} className={kit.secondary}>
              Go to the first page
            </Link>
          </>
        ) : city ? (
          <>
            <strong>No shows in {city} yet</strong>
            <p>New concerts land here as soon as organizers publish them.</p>
            <Link href="/concerts" className={kit.secondary}>
              See every city
            </Link>
          </>
        ) : (
          <>
            <strong>No concerts on sale right now</strong>
            <p>New shows appear here as soon as organizers publish them.</p>
          </>
        )}
      </div>
    );
  }

  const pages = Math.ceil(state.total / pageSize);
  return (
    <>
      <p className={styles.count} aria-live="polite">
        {state.total} {state.total === 1 ? "concert" : "concerts"}
        {city && ` in ${city}`}
      </p>
      <ul className={styles.grid}>
        {state.concerts.map((c) => (
          <li key={c.id} className={styles.item}>
            <ConcertCard concert={c} feature={false} />
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages" className={styles.pager}>
          {page > 1 ? (
            <Link href={concertsHref({ city, page: page - 1 })} className={kit.secondary}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className={styles.pageOf}>
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={concertsHref({ city, page: page + 1 })} className={kit.secondary}>
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
