import { execSync } from "node:child_process";
import { assertTestDatabase, TEST_DATABASE_URL } from "./test-db";

// Runs once before all test files: bring the test database up to the latest migration.
export default function setup(): void {
  assertTestDatabase(TEST_DATABASE_URL);
  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL, DIRECT_URL: TEST_DATABASE_URL },
  });
}
