// Database-backed tests run against a throwaway LOCAL Postgres, never Neon:
//
//   TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres npm test
//
// Each test file gets its own fresh database (dropped and re-created, then migrated), so files can
// run in parallel. Without TEST_DATABASE_URL these tests are skipped.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const skipWithoutDb = TEST_DATABASE_URL ? false : "set TEST_DATABASE_URL to a local Postgres to run";

/** Create a fresh, migrated database named fol_test_<name> and point DATABASE_URL at it. */
export async function freshDatabase(name: string) {
  const admin = new URL(TEST_DATABASE_URL!);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(admin.hostname)) {
    throw new Error(`TEST_DATABASE_URL must be a local Postgres (got ${admin.hostname}); these tests drop databases.`);
  }
  const dbName = `fol_test_${name}`;
  const client = new pg.Client({ connectionString: admin.href });
  await client.connect();
  await client.query(`drop database if exists ${dbName} with (force)`);
  await client.query(`create database ${dbName}`);
  await client.end();

  const url = new URL(admin.href);
  url.pathname = `/${dbName}`;
  const pool = new pg.Pool({ connectionString: url.href, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  await pool.end();
  process.env.DATABASE_URL = url.href;
  return url.href;
}
