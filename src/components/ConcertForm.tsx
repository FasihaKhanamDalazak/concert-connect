"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { concertBody, concertChanges, toLocalInput, type ConcertField } from "@/lib/concert-form";
import styles from "./AuthForm.module.css";

type Errors = { form?: ReactNode } & Partial<Record<ConcertField, string>>;

/**
 * New concert (no `concert`): POSTs, then opens its organizer page.
 * Edit: PATCHes only the changed fields and hands the saved concert to `onSaved`.
 */
export function ConcertForm({
  concert,
  onSaved,
  onCancel,
}: {
  concert?: Concert;
  onSaved?: (concert: Concert) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = concertBody(new FormData(e.currentTarget));
    setErrors({});

    let request: { method: string; path: string; json: object };
    if (concert) {
      const changes = concertChanges(concert, body);
      if (Object.keys(changes).length === 0) {
        setErrors({ form: "Nothing has changed." });
        return;
      }
      request = { method: "PATCH", path: `/api/concerts/${concert.id}`, json: changes };
    } else {
      // Which submit button was pressed: save as draft or publish now.
      const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
      const status = submitter?.value === "DRAFT" ? "DRAFT" : "PUBLISHED";
      request = { method: "POST", path: "/api/concerts", json: { ...body, status } };
    }

    setPending(true);
    try {
      const { concert: saved } = await api<ApiResponse<"ConcertResponse">>(request.path, {
        method: request.method,
        json: request.json,
      });
      if (concert) {
        setPending(false);
        onSaved?.(saved);
      } else {
        router.push(`/organizer/concerts/${saved.id}`);
      }
    } catch (err) {
      setErrors(saveErrors(err as ApiError));
      setPending(false);
    }
  }

  const fieldProps = (field: ConcertField) => ({
    id: field,
    name: field,
    className: styles.input,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${field}-error` : undefined,
  });
  const field = (name: ConcertField, label: string, input: ReactNode, hint?: string) => (
    <div className={styles.field}>
      <label htmlFor={name} className={styles.label}>
        {label}
      </label>
      {input}
      {hint && <p className={styles.hint}>{hint}</p>}
      {errors[name] && (
        <p id={`${name}-error`} className={styles.fieldError}>
          {errors[name]}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      {errors.form && (
        <p role="alert" className={styles.formError}>
          {errors.form}
        </p>
      )}
      {field(
        "artistName",
        "Artist",
        <input
          {...fieldProps("artistName")}
          defaultValue={concert?.artistName}
          required
          maxLength={200}
        />,
      )}
      {field(
        "title",
        "Show title",
        <input {...fieldProps("title")} defaultValue={concert?.title} required maxLength={200} />,
      )}
      {field(
        "venueName",
        "Venue",
        <input
          {...fieldProps("venueName")}
          defaultValue={concert?.venueName}
          required
          maxLength={200}
        />,
      )}
      {field(
        "city",
        "City",
        <input {...fieldProps("city")} defaultValue={concert?.city} required maxLength={100} />,
      )}
      {field(
        "startsAt",
        "Starts",
        <input
          {...fieldProps("startsAt")}
          type="datetime-local"
          defaultValue={concert && toLocalInput(concert.startsAt)}
          required
        />,
        "Your local time.",
      )}
      {field(
        "capacity",
        "Tickets",
        <input
          {...fieldProps("capacity")}
          type="number"
          inputMode="numeric"
          min={1}
          max={100_000}
          step={1}
          defaultValue={concert?.capacity}
          required
        />,
        concert
          ? "Cannot go below the tickets already held or booked."
          : "The fixed number of tickets for sale.",
      )}
      {field(
        "imageUrl",
        "Image URL (optional)",
        <input
          {...fieldProps("imageUrl")}
          type="url"
          defaultValue={concert?.imageUrl ?? ""}
          maxLength={2000}
          placeholder="https://"
        />,
        "An https link to a photo of the artist.",
      )}
      {field(
        "description",
        "Description (optional)",
        <textarea
          {...fieldProps("description")}
          defaultValue={concert?.description ?? ""}
          maxLength={5000}
          rows={5}
        />,
      )}

      {concert ? (
        <div className={styles.actions}>
          <button type="submit" disabled={pending} className={styles.submit}>
            {pending ? "Saving…" : "Save changes"}
          </button>
          <button type="button" onClick={onCancel} disabled={pending} className={styles.secondary}>
            Discard
          </button>
        </div>
      ) : (
        <div className={styles.actions}>
          <button
            type="submit"
            name="status"
            value="PUBLISHED"
            disabled={pending}
            className={styles.submit}
          >
            {pending ? "Saving…" : "Publish"}
          </button>
          <button
            type="submit"
            name="status"
            value="DRAFT"
            disabled={pending}
            className={styles.secondary}
          >
            Save as draft
          </button>
        </div>
      )}
    </form>
  );
}

function saveErrors(err: ApiError): Errors {
  switch (err.code) {
    case "VALIDATION_ERROR": {
      const details = err.details as {
        formErrors?: string[];
        fieldErrors?: Partial<Record<ConcertField, string[]>>;
      };
      const fields = details?.fieldErrors ?? {};
      return {
        form: details?.formErrors?.[0] ?? "Some details need fixing.",
        ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v?.[0]])),
      };
    }
    case "CAPACITY_BELOW_RESERVED":
      return { form: "Some details need fixing.", capacity: err.message };
    case "CONCERT_CANCELLED":
      return { form: "This concert is cancelled, so it can no longer be changed." };
    case "UNAUTHORIZED":
      return {
        form: (
          <>
            Your session has ended. <Link href="/login?next=/organizer">Log in again</Link>.
          </>
        ),
      };
    case "FORBIDDEN":
      return { form: "Only the concert's organizer can do this." };
    case "NETWORK_ERROR":
      return { form: err.message };
    default:
      return { form: "The concert could not be saved. Try again in a moment." };
  }
}
