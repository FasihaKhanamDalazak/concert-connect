"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type ApiResponse } from "@/lib/api";
import kit from "./ui/kit.module.css";
import styles from "./TicketPicker.module.css";

type Props = {
  concertId: string;
  available: number;
  /** Called with the server's latest count when the request is refused for lack of tickets. */
  onAvailable: (available: number) => void;
};

/** Chooses a quantity and creates a hold (shown to fans as "saved tickets"), then opens it. */
export function TicketPicker({ concertId, available, onAvailable }: Props) {
  const router = useRouter();
  const { status } = useSession();
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<ReactNode>(null);
  const [pending, setPending] = useState(false);
  const inputId = useId();
  const here = `/concerts/${concertId}`;
  const loginHref = `/login?next=${encodeURIComponent(here)}`;

  if (status === "unauthenticated") {
    return (
      <div className={styles.login}>
        <Link href={loginHref} className={`${kit.primary} ${styles.wide}`}>
          Log in to get tickets
        </Link>
        <p className={kit.hint}>
          New here?{" "}
          <Link href={`/register?next=${encodeURIComponent(here)}`}>Create an account</Link>
        </p>
      </div>
    );
  }

  // No per-order cap: a fan can take every ticket left.
  const most = Math.max(1, available);
  const chosen = Math.min(Math.max(1, quantity || 1), most);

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
      setError(pickErrorText(e, loginHref));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <div className={styles.fieldset}>
        <label htmlFor={inputId} className={kit.label}>
          How many tickets?
        </label>
        <div className={styles.stepper}>
          <button
            type="button"
            className={styles.step}
            onClick={() => setQuantity(chosen - 1)}
            disabled={chosen <= 1}
            aria-label="One fewer ticket"
          >
            &minus;
          </button>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={1}
            max={most}
            value={quantity === 0 ? "" : chosen}
            onChange={(e) => setQuantity(Math.floor(Number(e.target.value)) || 0)}
            onBlur={() => setQuantity(chosen)}
            className={styles.count}
          />
          <button
            type="button"
            className={styles.step}
            onClick={() => setQuantity(chosen + 1)}
            disabled={chosen >= most}
            aria-label="One more ticket"
          >
            +
          </button>
        </div>
        <p className={kit.hint}>
          {most === 1 ? "1 ticket left." : `You can take up to ${most.toLocaleString("en-GB")}.`}
        </p>
      </div>
      <button
        type="submit"
        disabled={pending || status === "loading"}
        className={`${kit.primary} ${styles.wide}`}
      >
        {pending
          ? "Saving your tickets…"
          : `Get ${chosen === 1 ? "1 ticket" : `${chosen} tickets`}`}
      </button>
      <p className={kit.hint}>We save them for 2 minutes while you confirm. No payment needed.</p>
      {error && (
        <p role="alert" className={kit.alert}>
          {error}
        </p>
      )}
    </form>
  );
}

function pickErrorText(e: ApiError, loginHref: string): ReactNode {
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
          Your session has ended. <Link href={loginHref}>Log in again</Link> to get tickets.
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
      return "Your tickets could not be saved. Try again in a moment.";
  }
}
