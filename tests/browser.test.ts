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
  await pool.query("truncate users, class_passes, usage_sessions, class_bookings cascade");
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

test("add a pass, check in, log a session, open details and archive on a phone-sized screen", async () => {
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
  await field("checkbox-does-not-expire").click();
  await field("button-save-pass").click();
  await card("Sunrise Yoga").getByText("Check In").click();
  await card("Sunrise Yoga").getByText("7 classes left").waitFor();

  await field("button-add-pass").click();
  await field("tab-usage-based").click();
  await field("input-studio-name").fill("Golf Simulator");
  await field("select-unit-type").click();
  await page.getByRole("option", { name: "Hours" }).click();
  await field("input-cost-per-unit").fill("50");
  await field("checkbox-does-not-expire").click();
  await field("button-save-pass").click();
  await card("Golf Simulator").getByText("Log Session").click();
  await field("input-units-used").fill("2");
  await field("button-save-session").click();
  await card("Golf Simulator").getByText("$100.00").waitFor();

  const details = field("modal-pass-details");
  await card("Golf Simulator").getByText("Details").click();
  await details.getByText("2 hours at $50.00").waitFor();
  await details.getByText("$50.00 per hour", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await card("Sunrise Yoga").getByText("Details").click();
  await details.getByText("1 of 8").waitFor();
  await page.keyboard.press("Escape");

  await card("Sunrise Yoga").locator("[data-testid^=button-archive]").click();
  await card("Sunrise Yoga").waitFor({ state: "detached" });
  expect(crashes).toEqual([]);
}, 60_000);
