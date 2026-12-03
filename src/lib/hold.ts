/** Whole seconds left until `expiresAt`, never negative. Rounded up so 0 means "expired". */
export function secondsLeft(expiresAt: string, nowMs: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - nowMs) / 1000));
}

/** 605 → "10:05". */
export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const memoryKeys = new Map<string, string>();

/**
 * One Idempotency-Key per hold, reused for every confirm attempt (double clicks, retries after a
 * dropped connection, a reload), so the server returns the same booking instead of a second one.
 * Kept in sessionStorage to survive a reload; in memory if storage is unavailable.
 */
export function confirmKeyFor(holdId: string): string {
  const name = `slotsync:confirm:${holdId}`;
  try {
    const existing = sessionStorage.getItem(name);
    if (existing) return existing;
    const key = crypto.randomUUID();
    sessionStorage.setItem(name, key);
    return key;
  } catch {
    let key = memoryKeys.get(name);
    if (!key) memoryKeys.set(name, (key = crypto.randomUUID()));
    return key;
  }
}
