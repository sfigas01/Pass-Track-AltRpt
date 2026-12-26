import type pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

// Empties the database and rebuilds it from the migration files.
export async function resetDatabase(pool: pg.Pool, migrationsFolder = "migrations") {
  await pool.query("drop schema public cascade; drop schema if exists drizzle cascade; create schema public;");
  await migrate(drizzle({ client: pool }), { migrationsFolder });
}
