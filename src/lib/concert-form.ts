import type { Concert } from "./api";

export const CONCERT_FIELDS = [
  "title",
  "artistName",
  "venueName",
  "city",
  "startsAt",
  "capacity",
  "imageUrl",
  "description",
] as const;
export type ConcertField = (typeof CONCERT_FIELDS)[number];
export type ConcertBody = {
  title: string;
  artistName: string;
  venueName: string;
  city: string;
  startsAt: string;
  capacity: number;
  imageUrl: string | null;
  description: string | null;
};

/** ISO instant -> `datetime-local` value in the browser's time zone. */
export function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * Concert form -> API body. A `datetime-local` value has no offset and is read as browser local
 * time. Anything malformed is passed through so the server's validation reports it on the field.
 */
export function concertBody(form: FormData): ConcertBody {
  const text = (k: ConcertField) => String(form.get(k) ?? "").trim();
  const local = new Date(text("startsAt"));
  return {
    title: text("title"),
    artistName: text("artistName"),
    venueName: text("venueName"),
    city: text("city"),
    startsAt: Number.isNaN(local.getTime()) ? text("startsAt") : local.toISOString(),
    capacity: Number(text("capacity")),
    imageUrl: text("imageUrl") || null,
    description: text("description") || null,
  };
}

/** Only the fields that differ, so an edit never re-sends (and re-validates) untouched ones. */
export function concertChanges(concert: Concert, body: ConcertBody): Partial<ConcertBody> {
  const same = (k: ConcertField) =>
    k === "startsAt"
      ? Date.parse(concert.startsAt) === Date.parse(body.startsAt)
      : (concert[k] ?? null) === body[k];
  return Object.fromEntries(CONCERT_FIELDS.filter((k) => !same(k)).map((k) => [k, body[k]]));
}
