import { assertTestDatabase, TEST_DATABASE_URL } from "./test-db";

// Runs in every test file before any app code reads the environment.
assertTestDatabase(TEST_DATABASE_URL);
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.AUTH_SECRET ??= "test-only-secret-not-used-in-production-0123";
