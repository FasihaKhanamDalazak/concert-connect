import { assertTestDatabase, TEST_DATABASE_URL } from "./test-db";

// Runs in every test file before any app code reads the environment.
assertTestDatabase(TEST_DATABASE_URL);
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.AUTH_SECRET ??= "test-only-secret-not-used-in-production-0123";
// Enough connections that concurrency tests put many transactions on PostgreSQL at once,
// instead of queueing them in Node.
process.env.DATABASE_POOL_MAX ??= "30";
