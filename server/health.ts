import { pool } from "./db";
import journal from "../migrations/meta/_journal.json";

// Migrations are applied by hand, so code can be deployed before the database is ready for it.
export async function isDatabaseUpToDate(): Promise<boolean> {
  const { rows: [table] } = await pool.query("select to_regclass('drizzle.__drizzle_migrations') is not null as present");
  if (!table.present) return false;

  const { rows: [latest] } = await pool.query("select max(created_at) as applied from drizzle.__drizzle_migrations");
  return Number(latest.applied) >= Math.max(...journal.entries.map((entry) => entry.when));
}
