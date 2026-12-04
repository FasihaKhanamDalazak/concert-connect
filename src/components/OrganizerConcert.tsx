"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { bookingRef } from "@/lib/bookings";
import { ConcertForm } from "./ConcertForm";
import { AccessNote, accessState, StatusBadge } from "./OrganizerDashboard";
import { ShowDate } from "./UpcomingConcerts";
import styles from "./Organizer.module.css";

type Data = {
  concert: Concert;
  available: number;
  holds: ApiResponse<"OrganizerHoldListResponse">["holds"];
  bookings: ApiResponse<"OrganizerBookingListResponse">["bookings"];
};
type Report = ApiResponse<"ReconciliationResponse">["reconciliation"];

type State =
  | { kind: "loading" }
  | { kind: "login" }
  | { kind: "forbidden" }
  | { kind: "notFound" }
  | { kind: "error"; error: ApiError }
  | ({ kind: "ready" } & Data);

const time = (iso: string, dateStyle?: "medium") =>
  new Intl.DateTimeFormat(undefined, { dateStyle, timeStyle: "short" }).format(new Date(iso));

export function OrganizerConcert({ id }: { id: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let current = true;
    const base = `/api/concerts/${id}`;
    Promise.all([
      api<ApiResponse<"ConcertResponse">>(base),
      api<ApiResponse<"AvailabilityResponse">>(`${base}/availability`),
      api<ApiResponse<"OrganizerHoldListResponse">>(`${base}/holds`),
      api<ApiResponse<"OrganizerBookingListResponse">>(`${base}/bookings`),
    ])
      .then(([{ concert }, { availability }, { holds }, { bookings }]) => {
        if (current) {
          setState({
            kind: "ready",
            concert,
            available: availability.availableTickets,
            holds,
            bookings,
          });
        }
      })
      .catch((error: ApiError) => {
        if (!current) return;
        setState(error.code === "NOT_FOUND" ? { kind: "notFound" } : accessState(error));
      });
    return () => {
      current = false;
    };
  }, [id, attempt]);

  const reload = () => {
    setReport(null);
    setAttempt((n) => n + 1);
  };

  async function setStatus(status: "PUBLISHED" | "CANCELLED") {
    setPending(true);
    setActionError("");
    try {
      await api(`/api/concerts/${id}`, { method: "PATCH", json: { status } });
      setAsking(false);
      setAnnouncement(
        status === "PUBLISHED"
          ? "Concert published. Tickets are on sale."
          : "Concert cancelled. Active holds were released.",
      );
      reload(); // cancelling releases holds, so every figure changes
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "UNAUTHORIZED") setState({ kind: "login" });
      else if (e.code === "CONCERT_CANCELLED") reload();
      else setActionError(e.code === "NETWORK_ERROR" ? e.message : "That did not work. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function checkInventory() {
    setPending(true);
    setActionError("");
    try {
      const { reconciliation } = await api<ApiResponse<"ReconciliationResponse">>(
        `/api/concerts/${id}/reconciliation`,
      );
      setReport(reconciliation);
    } catch (err) {
      const e = err as ApiError;
      setActionError(
        e.code === "NETWORK_ERROR" ? e.message : "The check could not run. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  if (state.kind === "notFound") {
    return (
      <p className={styles.note}>
        This concert does not exist. <Link href="/organizer">Back to your concerts</Link>
      </p>
    );
  }
  if (state.kind !== "ready") {
    return (
      <AccessNote
        state={state}
        next={`/organizer/concerts/${id}`}
        what="This concert"
        forbidden="Only this concert's organizer can manage it."
        onRetry={() => {
          setState({ kind: "loading" });
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  const { concert, available, holds, bookings } = state;
  const held = holds.reduce((n, h) => n + h.quantity, 0);
  const booked = bookings
    .filter((b) => b.status === "CONFIRMED")
    .reduce((n, b) => n + b.quantity, 0);
  const cancelled = concert.status === "CANCELLED";

  return (
    <>
      <title>{`${concert.artistName} · Organizer · SlotSync`}</title>
      <p aria-live="polite" className="visually-hidden">
        {announcement}
      </p>

      <p className={styles.back}>
        <Link href="/organizer">← Your concerts</Link>
      </p>
      <header className={styles.head}>
        <h1 className={styles.title}>{concert.artistName}</h1>
        <p className={styles.meta}>
          {concert.title} · {concert.venueName}, {concert.city}
        </p>
        <div className={styles.headRow}>
          <ShowDate iso={concert.startsAt} />
          <StatusBadge status={concert.status} />
          {concert.status === "PUBLISHED" && (
            <Link href={`/concerts/${concert.id}`}>Public page</Link>
          )}
        </div>
      </header>

      <dl className={styles.figures}>
        <div>
          <dt>Capacity</dt>
          <dd>{concert.capacity}</dd>
        </div>
        <div>
          <dt>Available</dt>
          <dd>{available}</dd>
        </div>
        <div>
          <dt>On hold</dt>
          <dd>{held}</dd>
        </div>
        <div>
          <dt>Booked</dt>
          <dd>{booked}</dd>
        </div>
      </dl>

      <div className={styles.toolbar}>
        {concert.status === "DRAFT" && (
          <button
            type="button"
            onClick={() => setStatus("PUBLISHED")}
            disabled={pending}
            className={styles.primary}
          >
            Publish
          </button>
        )}
        {!cancelled && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={pending}
            className={styles.secondary}
          >
            Edit details
          </button>
        )}
        <button
          type="button"
          onClick={checkInventory}
          disabled={pending}
          className={styles.secondary}
        >
          Check inventory
        </button>
        <button type="button" onClick={reload} disabled={pending} className={styles.secondary}>
          Refresh
        </button>
        {!cancelled && !asking && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            disabled={pending}
            className={styles.secondary}
          >
            Cancel concert
          </button>
        )}
      </div>

      {asking && (
        <div className={styles.ask} role="group" aria-label="Confirm cancelling the concert">
          <p>
            Cancel this concert? It comes off sale
            {held > 0 ? ` and ${held} held tickets are released` : ""}. Existing bookings are kept.
            This cannot be undone.
          </p>
          <div className={styles.toolbar}>
            <button
              type="button"
              onClick={() => setStatus("CANCELLED")}
              disabled={pending}
              className={styles.primary}
            >
              {pending ? "Cancelling…" : "Yes, cancel the concert"}
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              disabled={pending}
              className={styles.secondary}
            >
              Keep it
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <p role="alert" className={styles.error}>
          {actionError}
        </p>
      )}

      {report && (
        <div role="status" className={report.ok ? styles.ok : styles.problem}>
          {report.ok ? (
            <p>
              Inventory checks out: {report.figures.capacity} tickets = {report.figures.available}{" "}
              available + {report.figures.active} held + {report.figures.confirmed} booked, and the
              ledger agrees.
            </p>
          ) : (
            <>
              <p>The inventory check found {report.discrepancies.length} problem(s):</p>
              <ul>
                {report.discrepancies.map((d, i) => (
                  <li key={i}>{d.message}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {editing && (
        <section aria-labelledby="edit-heading" className={styles.section}>
          <h2 id="edit-heading" className={styles.heading}>
            Edit details
          </h2>
          <ConcertForm
            concert={concert}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              setAnnouncement("Changes saved.");
              reload(); // a capacity change moves the available figure
            }}
          />
        </section>
      )}

      <section aria-labelledby="holds-heading" className={styles.section}>
        <h2 id="holds-heading" className={styles.heading}>
          Active holds
        </h2>
        {holds.length === 0 ? (
          <p className={styles.note}>No tickets are on hold right now.</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Buyer</th>
                <th scope="col">Tickets</th>
                <th scope="col">Expires</th>
              </tr>
            </thead>
            <tbody>
              {holds.map((h) => (
                <tr key={h.id}>
                  <td>{h.user.name}</td>
                  <td>{h.quantity}</td>
                  <td>
                    <time dateTime={h.expiresAt}>{time(h.expiresAt)}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="bookings-heading" className={styles.section}>
        <h2 id="bookings-heading" className={styles.heading}>
          Bookings
        </h2>
        {bookings.length === 0 ? (
          <p className={styles.note}>No bookings yet.</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Ref</th>
                <th scope="col">Buyer</th>
                <th scope="col">Tickets</th>
                <th scope="col">Status</th>
                <th scope="col">Booked</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id} className={b.status === "CANCELLED" ? styles.muted : undefined}>
                  <td title={b.id}>{bookingRef(b.id)}</td>
                  <td>{b.user.name}</td>
                  <td>{b.quantity}</td>
                  <td>{b.status === "CONFIRMED" ? "Confirmed" : "Cancelled"}</td>
                  <td>
                    <time dateTime={b.createdAt}>{time(b.createdAt, "medium")}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
