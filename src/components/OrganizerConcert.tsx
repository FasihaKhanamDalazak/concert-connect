"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { bookingRef } from "@/lib/bookings";
import { ConcertForm } from "./ConcertForm";
import { AccessNote, accessState, StatusBadge } from "./OrganizerDashboard";
import kit from "./ui/kit.module.css";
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
          : "Concert cancelled. Reserved tickets were released.",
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
      <div className={kit.empty}>
        <strong>Concert not found</strong>
        <Link href="/organizer" className={kit.secondary}>
          Back to your concerts
        </Link>
      </div>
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
      <title>{`${concert.artistName} · Organizer | Concert Connect`}</title>
      <p aria-live="polite" className="visually-hidden">
        {announcement}
      </p>

      <header className={kit.head}>
        <div className={styles.headRow}>
          <StatusBadge status={concert.status} />
          <span className={styles.meta}>
            <time dateTime={concert.startsAt}>{time(concert.startsAt, "medium")}</time>
          </span>
          {concert.status === "PUBLISHED" && (
            <Link href={`/concerts/${concert.id}`} className={styles.publicLink}>
              View public page
            </Link>
          )}
        </div>
        <h1 className={kit.title}>{concert.artistName}</h1>
        <p className={kit.lede}>
          {concert.title} · {concert.venueName}, {concert.city}
        </p>
      </header>

      <dl className={styles.figures}>
        <div>
          <dt>Capacity</dt>
          <dd>{concert.capacity.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Available</dt>
          <dd>{available.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Reserved</dt>
          <dd>{held.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Booked</dt>
          <dd>{booked.toLocaleString()}</dd>
        </div>
      </dl>

      <div className={`${kit.actions} ${styles.toolbar}`}>
        {concert.status === "DRAFT" && (
          <button
            type="button"
            onClick={() => setStatus("PUBLISHED")}
            disabled={pending}
            className={kit.primary}
          >
            Publish
          </button>
        )}
        {!cancelled && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={pending}
            className={kit.secondary}
          >
            Edit details
          </button>
        )}
        <button type="button" onClick={checkInventory} disabled={pending} className={kit.secondary}>
          Check inventory
        </button>
        <button type="button" onClick={reload} disabled={pending} className={kit.secondary}>
          Refresh
        </button>
        {!cancelled && !asking && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            disabled={pending}
            className={kit.danger}
          >
            Cancel concert
          </button>
        )}
      </div>

      {asking && (
        <div className={styles.ask} role="group" aria-label="Confirm cancelling the concert">
          <p>
            Cancel this concert? It comes off sale
            {held > 0 ? ` and ${held} reserved tickets are released` : ""}. Existing bookings are
            kept. This cannot be undone.
          </p>
          <div className={kit.actions}>
            <button
              type="button"
              onClick={() => setStatus("CANCELLED")}
              disabled={pending}
              className={kit.danger}
            >
              {pending ? "Cancelling…" : "Yes, cancel the concert"}
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              disabled={pending}
              className={kit.quiet}
            >
              Keep it
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <p role="alert" className={kit.alert}>
          {actionError}
        </p>
      )}

      {report && (
        <div role="status" className={report.ok ? kit.success : kit.alert}>
          {report.ok ? (
            <p>
              Inventory checks out: {report.figures.capacity} tickets = {report.figures.available}{" "}
              available + {report.figures.active} reserved + {report.figures.confirmed} booked, and
              the ledger agrees.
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
        <section aria-labelledby="edit-heading" className={`${kit.section} ${styles.panel}`}>
          <h2 id="edit-heading" className={kit.sectionTitle}>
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

      <section aria-labelledby="holds-heading" className={kit.section}>
        <h2 id="holds-heading" className={kit.sectionTitle}>
          Reserved now
        </h2>
        {holds.length === 0 ? (
          <p className={styles.quietNote}>
            No tickets are reserved right now. Fans have 2 minutes to confirm once they pick
            tickets.
          </p>
        ) : (
          <div className={styles.tableWrap}>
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
          </div>
        )}
      </section>

      <section aria-labelledby="bookings-heading" className={kit.section}>
        <h2 id="bookings-heading" className={kit.sectionTitle}>
          Bookings
        </h2>
        {bookings.length === 0 ? (
          <p className={styles.quietNote}>No bookings yet.</p>
        ) : (
          <div className={styles.tableWrap}>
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
                  <tr key={b.id} data-cancelled={b.status === "CANCELLED" || undefined}>
                    <td title={b.id} className={styles.ref}>
                      {bookingRef(b.id)}
                    </td>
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
          </div>
        )}
      </section>
    </>
  );
}
