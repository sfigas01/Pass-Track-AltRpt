import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../server/db";
import { isDatabaseUpToDate } from "../server/health";
import { resetDatabase } from "./reset-database";

// A copy of migrations/ that stops at the baseline, which is how the live database started.
const baselineOnly = mkdtempSync(path.join(tmpdir(), "pass-track-"));

beforeAll(async () => {
  cpSync("migrations", baselineOnly, { recursive: true });
  const journal = path.join(baselineOnly, "meta/_journal.json");
  const contents = JSON.parse(readFileSync(journal, "utf8"));
  writeFileSync(journal, JSON.stringify({ ...contents, entries: contents.entries.slice(0, 1) }));

  await resetDatabase(pool, baselineOnly);
  await pool.query(`
    insert into users (id, email) values ('ana', 'ana@example.com');
    insert into class_passes (id, user_id, studio_name, tracking_type, purchase_date, cost, archived) values
      ('evening', 'ana', 'Golf', 'usage_based', '2026-01-01 02:30', 30000, false),
      ('summer', 'ana', 'Yoga', 'class_pack', '2025-07-02 03:30', 18000, true),
      ('free', 'ana', 'Trial', 'class_pack', '2025-07-02 12:00', 0, false);
    insert into usage_sessions (id, pass_id, session_date, units, cost_per_unit, cost) values
      ('range', 'evening', '2026-01-10 12:00', 1.5, 5000, 7500);
  `);
});

afterAll(async () => {
  await pool.end();
  rmSync(baselineOnly, { recursive: true });
});

test("upgrading a database that has data keeps the data and dates each payment", async () => {
  const saved = async () => [
    (await pool.query("select * from class_passes order by id")).rows,
    (await pool.query("select * from usage_sessions")).rows,
  ];
  const before = await saved();
  expect(await isDatabaseUpToDate()).toBe(false);

  await migrate(db, { migrationsFolder: "migrations" });

  expect(await isDatabaseUpToDate()).toBe(true);
  // What was saved is unchanged; prices from before tax was recorded count as already including it.
  expect(await saved()).toMatchObject(before.map((rows) => rows.map((row) => ({ ...row, tax_rate: 0 }))));
  // Both purchases were made in the evening in Toronto, which is the next day in UTC.
  const { rows } = await pool.query("select pass_id, kind, amount, paid_on::text from payments order by pass_id");
  expect(rows).toEqual([
    { pass_id: "evening", kind: "purchase", amount: 30000, paid_on: "2025-12-31" },
    { pass_id: "summer", kind: "purchase", amount: 18000, paid_on: "2025-07-01" },
  ]);
});
