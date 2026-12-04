/**
 * Where to send the user after login, from a `?next=` value. Only same-site paths are allowed:
 * anything else (absolute URLs, `//host`, `/\host`) falls back to "/", so the login page cannot
 * be used as an open redirect.
 */
/**
 * Where to go after logging in. With no particular destination (the home page), skip the landing
 * page and go to the main thing this account does: organizers to their dashboard, fans to concerts.
 */
export function landingPath(next: string, role: string | undefined): string {
  if (next !== "/") return next;
  return role === "ORGANIZER" ? "/organizer" : "/concerts";
}

export function safeNextPath(raw: unknown): string {
  if (typeof raw !== "string" || !raw.startsWith("/")) return "/";
  if (raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  return raw;
}
