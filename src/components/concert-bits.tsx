import type { ApiError, Concert } from "@/lib/api";

type ConcertLike = Pick<Concert, "startsAt" | "availableTickets" | "capacity">;

export const showDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { day: "2-digit" }).format(new Date(iso));
export const showMonth = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(iso));
export const showWhen = (iso: string) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

/** "Sold out", "Only 4 left" (the last tenth, or under 10), or "312 left". */
export function ticketsLeft({ availableTickets: left, capacity }: ConcertLike) {
  if (left === 0) return { label: "Sold out", tone: "out" as const };
  if (left < 10 || left <= capacity / 10)
    return { label: `Only ${left} left`, tone: "low" as const };
  return { label: `${left.toLocaleString()} left`, tone: "open" as const };
}

/** Share of tickets already taken, 0–1, for the availability bar. */
export const takenShare = ({ availableTickets, capacity }: ConcertLike) =>
  capacity > 0 ? 1 - availableTickets / capacity : 1;

/**
 * A concert's picture. The app's own /images get a small variant for cards; an organizer's https
 * URL is used as given. Concerts without a picture get a type-only poster from the caller.
 */
export function ConcertImage({
  src,
  alt,
  sizes,
  className,
  priority,
}: {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  const own = /^\/images\/[\w-]+\.webp$/.test(src);
  return (
    // Organizer images come from any https host, so next/image's host allow-list does not fit.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      srcSet={own ? `${src.replace(/\.webp$/, "-720.webp")} 720w, ${src} 1248w` : undefined}
      sizes={own ? sizes : undefined}
      alt={alt}
      className={className}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
    />
  );
}

/** Plain-language message for a failed load, e.g. errorText(error, "Your tickets"). */
export function errorText(error: ApiError, what = "Concerts") {
  if (error.code === "SERVICE_UNAVAILABLE" || error.code === "RATE_LIMITED") {
    const wait = error.retryAfter ? ` Try again in ${error.retryAfter} seconds.` : "";
    return `${what} could not be loaded right now.${wait}`;
  }
  if (error.code === "NETWORK_ERROR") return error.message;
  return `${what} could not be loaded. Try again, and if it keeps failing, come back later.`;
}
