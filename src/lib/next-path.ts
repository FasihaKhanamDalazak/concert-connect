/**
 * Where to send the user after login, from a `?next=` value. Only same-site paths are allowed:
 * anything else (absolute URLs, `//host`, `/\host`) falls back to "/", so the login page cannot
 * be used as an open redirect.
 */
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== "string" || !raw.startsWith("/")) return "/";
  if (raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  return raw;
}
