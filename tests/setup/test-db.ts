export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://slotsync:slotsync@localhost:5434/slotsync_test";

// Tests truncate every table, so refuse to point them at anything but a *_test database.
export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, "");
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to run tests against database "${name}": name must end in "_test".`);
  }
}
