import { readFileSync } from "fs";
import { afterAll, beforeAll, expect, test } from "vitest";
import { pool } from "../server/db";

const backfill = readFileSync("migrations/0001_payments.sql", "utf8").split("--> statement-breakpoint").pop()!;

beforeAll(async () => {
  await pool.query("truncate users, class_passes, payments, usage_sessions, class_bookings cascade");
  await pool.query("insert into users (id, email) values ('ana', 'ana@example.com')");
});

afterAll(() => pool.end());

test("existing passes each get one payment, dated by the Toronto calendar", async () => {
  await pool.query(`insert into class_passes (id, user_id, studio_name, purchase_date, cost, archived) values
    ('evening', 'ana', 'Golf', '2026-01-01 02:30', 30000, false),
    ('summer', 'ana', 'Yoga', '2025-07-02 03:30', 18000, true),
    ('free', 'ana', 'Trial', '2025-07-02 12:00', 0, false)`);
  await pool.query(backfill);

  const { rows } = await pool.query("select pass_id, kind, amount, paid_on::text from payments order by pass_id");
  expect(rows).toEqual([
    { pass_id: "evening", kind: "purchase", amount: 30000, paid_on: "2025-12-31" },
    { pass_id: "summer", kind: "purchase", amount: 18000, paid_on: "2025-07-01" },
  ]);
});
