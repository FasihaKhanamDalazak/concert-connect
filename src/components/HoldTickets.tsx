"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type ApiResponse } from "@/lib/api";
import styles from "./HoldTickets.module.css";

// shortcut: mirrors the server's default MAX_TICKETS_PER_HOLD; if it is set lower, the server's
// own "At most N tickets" message is shown. Expose the limit in the API if it ever varies.
const MAX_PER_HOLD = 6;

type Props = {
  concertId: string;
  available: number;
  /** Called with the server's latest count when a hold is refused for lack of tickets. */
  onAvailable: (available: number) => void;
};

export function HoldTickets({ concertId, available, onAvailable }: Props) {
  const router = useRouter();
  const { status } = useSession();
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<ReactNode>(null);
  const [pending, setPending] = useState(false);
  const here = `/concerts/${concertId}`;
  const loginHref = `/login?next=${encodeURIComponent(here)}`;

  if (status === "unauthenticated") {
    return (
      <p className={styles.login}>
        <Link href={loginHref} className={styles.button}>
          Log in to hold tickets
        </Link>
      </p>
    );
  }

  const options = Math.max(1, Math.min(MAX_PER_HOLD, available));
  const chosen = Math.min(quantity, options);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { hold } = await api<ApiResponse<"HoldResponse">>(
        `/api/concerts/${encodeURIComponent(concertId)}/holds`,
        { method: "POST", json: { quantity: chosen } },
      );
      router.push(`/holds/${hold.id}`);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "INSUFFICIENT_INVENTORY") {
        const left = (e.details as { available?: number })?.available;
        if (typeof left === "number") onAvailable(left);
      }
      setError(holdErrorText(e, loginHref));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <label htmlFor="quantity" className={styles.label}>
        Tickets
      </label>
      <div className={styles.row}>
        <select
          id="quantity"
          value={chosen}
          onChange={(e) => setQuantity(Number(e.target.value))}
          className={styles.select}
        >
          {Array.from({ length: options }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending || status === "loading"} className={styles.button}>
          {pending ? "Holding…" : `Hold ${chosen === 1 ? "ticket" : `${chosen} tickets`}`}
        </button>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );
}

function holdErrorText(e: ApiError, loginHref: string): ReactNode {
  switch (e.code) {
    case "INSUFFICIENT_INVENTORY": {
      const left = (e.details as { available?: number })?.available;
      return left
        ? `Someone got there first: only ${left} left now. Choose fewer and try again.`
        : "Someone got there first: these tickets are gone.";
    }
    case "UNAUTHORIZED":
      return (
        <>
          Your session has ended. <Link href={loginHref}>Log in again</Link> to hold tickets.
        </>
      );
    case "CONCERT_CANCELLED":
      return "This concert has been cancelled.";
    case "CONCERT_UNAVAILABLE":
      return "This concert has already started, so tickets are no longer on sale.";
    case "VALIDATION_ERROR": {
      const msg = (e.details as { fieldErrors?: { quantity?: string[] } })?.fieldErrors
        ?.quantity?.[0];
      return msg ? `${msg}.` : "Choose how many tickets you want.";
    }
    case "NOT_FOUND":
      return "This concert is no longer listed.";
    case "NETWORK_ERROR":
      return e.message;
    default:
      return "Your tickets could not be held. Try again in a moment.";
  }
}
