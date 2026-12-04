"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type ApiResponse, type Concert } from "@/lib/api";
import { concertBody, concertChanges, toLocalInput, type ConcertField } from "@/lib/concert-form";
import kit from "./ui/kit.module.css";
import styles from "./Organizer.module.css";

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
  // Unique ids: visited pages stay mounted (hidden), so a fixed id like "city" could repeat.
  const uid = useId();
  const idOf = (part: string) => `${uid}-${part}`;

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

  const fieldProps = (field: ConcertField, hasHint = false) => ({
    id: idOf(field),
    name: field,
    className: kit.input,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby":
      [hasHint && idOf(`${field}-hint`), errors[field] && idOf(`${field}-error`)]
        .filter(Boolean)
        .join(" ") || undefined,
  });
  const field = (
    name: ConcertField,
    label: string,
    input: ReactNode,
    hint?: string,
    wide?: boolean,
  ) => (
    <div className={`${kit.field} ${wide ? styles.wide : ""}`}>
      <label htmlFor={idOf(name)} className={kit.label}>
        {label}
      </label>
      {input}
      {hint && (
        <p id={idOf(`${name}-hint`)} className={kit.hint}>
          {hint}
        </p>
      )}
      {errors[name] && (
        <p id={idOf(`${name}-error`)} className={kit.fieldError}>
          {errors[name]}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={onSubmit} className={kit.form}>
      {errors.form && (
        <p role="alert" className={kit.alert}>
          {errors.form}
        </p>
      )}
      <div className={styles.formGrid}>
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
            {...fieldProps("startsAt", true)}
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
            {...fieldProps("capacity", true)}
            type="number"
            inputMode="numeric"
            min={1}
            max={100_000}
            step={1}
            defaultValue={concert?.capacity}
            required
          />,
          concert
            ? "Cannot go below the tickets already reserved or booked."
            : "The fixed number of tickets for sale.",
        )}
        {field(
          "imageUrl",
          "Image URL (optional)",
          <input
            {...fieldProps("imageUrl", true)}
            type="url"
            defaultValue={concert?.imageUrl ?? ""}
            maxLength={2000}
            placeholder="https://"
          />,
          "An https link to a photo of the artist.",
          true,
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
          undefined,
          true,
        )}
      </div>

      {concert ? (
        <div className={kit.actions}>
          <button type="submit" disabled={pending} className={kit.primary}>
            {pending ? "Saving…" : "Save changes"}
          </button>
          <button type="button" onClick={onCancel} disabled={pending} className={kit.quiet}>
            Discard
          </button>
        </div>
      ) : (
        <div className={kit.actions}>
          <button
            type="submit"
            name="status"
            value="PUBLISHED"
            disabled={pending}
            className={kit.primary}
          >
            {pending ? "Saving…" : "Publish"}
          </button>
          <button
            type="submit"
            name="status"
            value="DRAFT"
            disabled={pending}
            className={kit.secondary}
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
