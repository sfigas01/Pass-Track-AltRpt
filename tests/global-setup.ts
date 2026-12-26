import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error("Set TEST_DATABASE_URL to an empty Postgres database. See README.md.");
  }
  // The tests erase everything in this database, so never accept a real one.
  if (!new URL(url).pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must name a database ending in _test.");
  }

  const pool = new pg.Pool({ connectionString: url });
  await pool.query("drop schema public cascade; drop schema if exists drizzle cascade; create schema public;");
  await migrate(drizzle({ client: pool }), { migrationsFolder: "migrations" });
  await pool.end();
}
