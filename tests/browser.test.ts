import type { Server } from "http";
import type { AddressInfo } from "net";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import express from "express";
import { chromium, type Browser } from "playwright-core";
import { build } from "vite";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

vi.mock("../server/auth", () => import("./fake-auth"));

import { pool } from "../server/db";
import { registerRoutes } from "../server/routes";

const site = mkdtempSync(path.join(tmpdir(), "pass-track-"));
let server: Server;
let browser: Browser;

beforeAll(async () => {
  await pool.query("truncate users, class_passes, usage_sessions cascade");
  await pool.query("insert into users (id, email) values ('ana', 'ana@example.com')");

  await build({ configFile: "vite.config.ts", logLevel: "error", build: { outDir: site } });
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  app.use(express.static(site));
  await new Promise<void>((resolve) => server.listen(0, resolve));
  browser = await chromium.launch({ channel: "chrome" });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
  rmSync(site, { recursive: true });
});

test("add, check in, extend, log a session, renew, open details and archive on a phone-sized screen", async () => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-test-user": "ana" },
  });
  page.setDefaultTimeout(10_000);
  const crashes: string[] = [];
  page.on("pageerror", (error) => crashes.push(error.message));
  const field = (id: string) => page.getByTestId(id);
  const card = (name: string) => page.locator("[data-testid^=card-pass-]", { hasText: name });

  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);

  await field("button-add-pass").click();
  await field("input-studio-name").fill("Sunrise Yoga");
  await field("input-total-classes").fill("8");
  await field("input-cost").fill("100");
  await field("text-with-tax").getByText("$113.00").waitFor(); // Ontario unless changed
  await field("checkbox-does-not-expire").click();
  await field("button-save-pass").click();
  await card("Sunrise Yoga").getByText("Check In").click();
  await card("Sunrise Yoga").getByText("7 classes left").waitFor();

  await card("Sunrise Yoga").getByText("Extend").click();
  await field("input-additional-classes").fill("4");
  await field("input-additional-cost").fill("50");
  await field("text-with-tax").getByText("$56.50").waitFor();
  await field("input-paid-on").fill("2026-01-05");
  await field("button-submit-extend").click();
  await card("Sunrise Yoga").getByText("$169.50").waitFor();

  await field("button-add-pass").click();
  await field("tab-usage-based").click();
  await field("input-studio-name").fill("Golf Simulator");
  await field("select-unit-type").click();
  await page.getByRole("option", { name: "Hours" }).click();
  await field("input-cost-per-unit").fill("50");
  await field("input-membership-fee").fill("80");
  await field("input-tax-rate").fill("0");
  await field("input-paid-on").fill("2025-11-10");
  await field("checkbox-does-not-expire").click();
  await field("button-save-pass").click();
  await card("Golf Simulator").getByText("Log Session").click();
  await field("input-units-used").fill("2");
  await field("button-save-session").click();
  await card("Golf Simulator").getByText("$100.00").waitFor();

  await card("Golf Simulator").getByText("Renew").click();
  await field("input-renew-amount").fill("90");
  await field("input-paid-on").fill("2026-02-01");
  await field("button-submit-renew").click();
  await card("Golf Simulator").getByText("Membership: $90.00").waitFor();

  const { rows } = await pool.query("select kind, amount, paid_on::text from payments where paid_on < '2026-03-01' order by paid_on");
  expect(rows).toEqual([
    { kind: "purchase", amount: 8000, paid_on: "2025-11-10" },
    { kind: "extension", amount: 5650, paid_on: "2026-01-05" },
    { kind: "renewal", amount: 9000, paid_on: "2026-02-01" },
  ]);

  const details = field("modal-pass-details");
  await card("Golf Simulator").getByText("Details").click();
  await details.getByText("2 hours at $50.00").waitFor();
  await details.getByText("$50.00 per hour", { exact: true }).waitFor();
  await details.getByRole("button", { name: "Close" }).click();
  await card("Sunrise Yoga").getByText("Details").click();
  await details.getByText("1 of 12").waitFor();
  await field("input-visited-on").fill("2026-01-10");
  await field("button-add-visit").click();
  await details.getByText("Jan 10, 2026").waitFor();
  await details.getByText("2 of 12").waitFor();
  await details.getByRole("button", { name: "Close" }).click();

  await card("Sunrise Yoga").locator("[data-testid^=button-archive]").click();
  await card("Sunrise Yoga").waitFor({ state: "detached" });

  // Paid in 2025: the $80 golf membership. The archived yoga pass still counts in later years.
  await field("link-spending").click();
  const year = field("text-spending-year");
  while ((await year.textContent()) !== "2025") await page.getByRole("button", { name: "Previous year" }).click();
  await field("text-spending-total").getByText("$80.00").waitFor();
  await page.getByRole("button", { name: "Next year" }).click();
  await field("card-spending-Sunrise Yoga").click();
  await field("card-spending-Sunrise Yoga").getByText("Extension").waitFor();

  // Winter golf crosses New Year: the $80 and $90 memberships, and no yoga.
  await page.getByRole("tab", { name: "Season" }).click();
  await field("button-new-season").click();
  await field("input-season-name").fill("Winter 2025–26");
  await field("input-season-start").fill("2025-11-01");
  await field("input-season-end").fill("2026-03-31");
  await page.getByRole("checkbox", { name: "Golf Simulator" }).click();
  await field("button-save-season").click();
  await field("text-spending-total").getByText("$170.00").waitFor();

  await field("button-copy-season").click();
  await field("button-save-season").click();
  await field("select-season").getByText("Winter 2026–27").waitFor();
  await field("button-edit-season").click();
  await field("button-delete-season").click();
  await field("button-delete-season").click();
  await field("select-season").getByText("Winter 2025–26").waitFor();

  // Fix a session and a payment from the spending page: the session belongs to last December.
  await page.getByRole("tab", { name: "Year" }).click();
  await field("card-spending-Golf Simulator").click();
  await field("card-spending-Golf Simulator").getByText("2 hours", { exact: true }).click();
  await field("section-sessions").getByRole("button", { name: /^Edit/ }).click();
  await field("input-session-day").fill("2025-12-20");
  await field("input-session-units").fill("4");
  await field("button-save-correction").click();
  await details.getByText("4 hours at $50.00").waitFor();
  await field("section-payments").getByRole("button", { name: /Membership/ }).click();
  await field("input-payment-day").fill("2025-10-01");
  await field("input-payment-amount").fill("90.40");
  await field("button-save-correction").click();
  await field("section-payments").getByText("Oct 1, 2025").waitFor();
  await details.getByRole("button", { name: "Close" }).click();

  // The membership moved out of the season, so $90 + $200 is left.
  await page.getByRole("tab", { name: "Season" }).click();
  await field("text-spending-total").getByText("$290.00").waitFor();
  await field("card-spending-Golf Simulator").click();
  await field("card-spending-Golf Simulator").getByText("4 hours", { exact: true }).click();
  await field("section-sessions").getByRole("button", { name: /^Edit/ }).click();
  await field("button-delete-session").click();
  await field("button-delete-session").click();
  await details.getByText("No sessions logged yet.").waitFor();
  await details.getByRole("button", { name: "Close" }).click();
  await field("text-spending-total").getByText("$90.00").waitFor();

  // Whole-dollar prices start ticked; the membership has cents, so it already included tax.
  await field("button-add-tax").click();
  const older = field("modal-add-tax");
  expect(await older.getByRole("checkbox", { name: /Renewal/ }).isChecked()).toBe(true);
  expect(await older.getByRole("checkbox", { name: /Rate for new sessions/ }).isChecked()).toBe(true);
  expect(await older.getByRole("checkbox", { name: /Oct 1, 2025/ }).isChecked()).toBe(false);
  await field("modal-add-tax").getByText("was $90.00").waitFor();
  await field("button-save-tax").click();
  await field("text-spending-total").getByText("$101.70").waitFor();
  expect(crashes).toEqual([]);
}, 60_000);

test("load a prepaid pass, add courses, play from the balance and add money", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "x-test-user": "ana" } });
  page.setDefaultTimeout(10_000);
  const field = (id: string) => page.getByTestId(id);
  const card = page.locator("[data-testid^=card-pass-]", { hasText: "Prepaid Golf" });
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);

  await field("button-add-pass").click();
  await field("tab-prepaid").click();
  await field("input-studio-name").fill("Prepaid Golf");
  await field("input-free-rounds").fill("1");
  await field("input-cost").fill("300");
  await field("checkbox-does-not-expire").click();
  await field("button-save-pass").click();
  await card.getByText("$300.00", { exact: true }).waitFor();

  const details = field("modal-pass-details");
  await card.getByRole("button", { name: "Details" }).click();
  await field("button-edit-courses").click();
  await field("button-rate-sheet").click();
  await field("button-save-courses").click();
  await details.getByText("Prime time $135.00 · After 2 PM $112.00 · Twilight $99.00 · Super twilight $76.00").waitFor();
  await field("button-edit-courses").click();
  for (let left = 5; left > 0; left--) await details.getByRole("button", { name: /^Remove (Lion|Royal|Carl|Cent)/ }).first().click();
  await field("button-add-course").click();
  await field("input-course-0").fill("Lakeside");
  for (const [row, name] of ["Regular", "Evening"].entries()) {
    await details.getByRole("button", { name: "Add a rate" }).click();
    await details.getByPlaceholder("Rate name").nth(row).fill(name);
  }
  await field("input-price-0-0").fill("120");
  await field("input-price-0-1").fill("90");
  await field("button-add-course").click();
  await field("input-course-1").fill("Hillside");
  await field("input-price-1-0").fill("60");
  await field("input-price-1-1").fill("45");
  await details.getByLabel("Free rounds included").fill("1");
  await field("button-save-courses").click();
  await details.getByText("Regular $60.00 · Evening $45.00").waitFor();
  await details.getByRole("button", { name: "Close" }).click();

  const play = async (rate: string, source?: string) => {
    await card.getByText("Log Round").click();
    await field("select-round-course").click();
    await page.getByRole("option", { name: "Lakeside" }).click();
    await field("select-round-rate").click();
    await page.getByRole("option", { name: rate }).click();
    if (source) await field(`radio-${source}`).click();
    await field("button-save-round").click();
  };
  await play("Evening");
  await card.getByText("$210.00", { exact: true }).waitFor();
  await play("Regular", "free");
  await card.getByText("0 of 1 free rounds left").waitFor();
  await play("Regular", "free");
  await page.getByRole("alert").getByText("no free rounds left").waitFor();
  await field("radio-balance").click();
  await field("button-save-round").click();
  await card.getByText("$90.00", { exact: true }).waitFor();
  await card.getByText("Running low").waitFor();

  await card.getByText("Add Money").click();
  await field("input-renew-amount").fill("200");
  await field("button-submit-renew").click();
  await card.getByText("$290.00", { exact: true }).waitFor();
  await card.getByRole("button", { name: "Details" }).click();
  await field("section-by-course").getByText("3 rounds, $210.00 of balance").waitFor();
}, 60_000);

test("a membership with free hours each week charges only the extra hours", async () => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-test-user": "ana" },
    timezoneId: "America/Toronto", // free hours go by Ontario days
  });
  page.setDefaultTimeout(10_000);
  const field = (id: string) => page.getByTestId(id);
  const card = page.locator("[data-testid^=card-pass-]", { hasText: "Maple" });
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);

  await field("button-add-pass").click();
  await field("tab-usage-based").click();
  await field("input-studio-name").fill("Maple");
  await field("select-unit-type").click();
  await page.getByRole("option", { name: "Hours" }).click();
  await field("input-cost-per-unit").fill("50");
  await field("input-membership-fee").fill("500");
  await field("input-new-weekly-free").fill("2");
  await field("checkbox-does-not-expire").click();
  await field("button-save-pass").click();
  await card.getByText("2 of 2 hours left").waitFor();

  await card.getByText("Log Session").click();
  await field("input-units-used").fill("3");
  await field("text-free-units").getByText("2 free").waitFor();
  await field("text-with-tax").getByText("$56.50").waitFor();
  await field("button-save-session").click();
  await card.getByText("0 of 2 hours left").waitFor();
  await card.getByText("$56.50").waitFor();

  await card.getByText("Details").click();
  await page.getByText("3 hours at $50.00 + 13% tax, 2 free").waitFor();
  await field("button-edit-weekly-free").click();
  await field("input-weekly-free").fill("2.5");
  await field("button-save-weekly-free").click();
  await field("section-sessions").getByText("$28.25").waitFor();
}, 60_000);
