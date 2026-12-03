/** Reads the concert list's `?city=&page=` search params. Anything invalid falls back to the default. */
export function parseConcertsQuery(params: Record<string, string | string[] | undefined>) {
  const city = typeof params.city === "string" ? params.city.trim().slice(0, 100) : "";
  const page =
    typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page) ? +params.page : 1;
  return { city, page };
}

/** The concert list URL for a city filter and page, leaving out defaults. */
export function concertsHref({ city = "", page = 1 }: { city?: string; page?: number }) {
  const q = new URLSearchParams();
  if (city) q.set("city", city);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `/concerts?${s}` : "/concerts";
}
