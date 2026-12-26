import type { Server } from "http";
import type { AddressInfo } from "net";
import express from "express";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

// Sign-in goes through Google, so tests name the user in a header instead.
vi.mock("../server/auth", () => ({
  setupAuth: async () => {},
  isAuthenticated: (req: any, res: any, next: any) => {
    const sub = req.headers["x-test-user"];
    if (!sub) return res.status(401).json({ message: "Unauthorized" });
    req.user = { claims: { sub } };
    next();
  },
}));

import { pool } from "../server/db";
import { registerRoutes } from "../server/routes";

let server: Server;
let base: string;

async function call(method: string, path: string, body?: unknown, user: string | null = "ana") {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : undefined };
}

const classPack = { trackingType: "class_pack", studioName: "Sunrise Yoga", totalClasses: 2, cost: 18000 };
const golf = { trackingType: "usage_based", studioName: "Golf Simulator", unitType: "hours", costPerUnit: 4999, cost: 0 };

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

beforeEach(async () => {
  await pool.query("truncate users, class_passes, usage_sessions, class_bookings cascade");
  await pool.query("insert into users (id, email) values ('ana', 'ana@example.com'), ('ben', 'ben@example.com')");
});

test("a new class pack starts with all its classes", async () => {
  const { status, body } = await call("POST", "/class-passes", classPack);
  expect(status).toBe(201);
  expect(body).toMatchObject({ totalClasses: 2, remainingClasses: 2, cost: 18000, archived: false });
});

test("each check-in uses one class, and stops at zero", async () => {
  const { body: pass } = await call("POST", "/class-passes", classPack);
  const checkIn = () => call("POST", `/class-passes/${pass.id}/check-in`);

  expect((await checkIn()).body.remainingClasses).toBe(1);
  expect((await checkIn()).body.remainingClasses).toBe(0);
  expect((await checkIn()).status).toBe(400);
  expect((await call("GET", `/class-passes/${pass.id}`)).body.remainingClasses).toBe(0);
});

test("extending adds classes and converts dollars to cents", async () => {
  const { body: pass } = await call("POST", "/class-passes", classPack);
  await call("POST", `/class-passes/${pass.id}/check-in`);
  const { body } = await call("POST", `/class-passes/${pass.id}/extend`, { additionalClasses: 5, additionalCost: 49.99 });
  expect(body).toMatchObject({ totalClasses: 7, remainingClasses: 6, cost: 22999 });
});

test("a session costs units times rate, rounded to the cent", async () => {
  const { body: pass } = await call("POST", "/class-passes", golf);
  const { status, body } = await call("POST", "/usage-sessions", { passId: pass.id, units: 1.5 });
  expect(status).toBe(201);
  expect(body).toMatchObject({ units: 1.5, costPerUnit: 4999, cost: 7499 });
});

test("a session keeps its own date and custom rate, and counts in the totals", async () => {
  const { body: pass } = await call("POST", "/class-passes", golf);
  const { body } = await call("POST", "/usage-sessions", {
    passId: pass.id, units: 2, costPerUnit: 3000, sessionDate: "2026-01-10T12:00:00.000Z",
  });
  expect(body).toMatchObject({ cost: 6000, sessionDate: "2026-01-10T12:00:00.000Z" });

  await call("POST", "/usage-sessions", { passId: pass.id, units: 1 });
  const totals = await call("GET", `/class-passes/${pass.id}/analytics`);
  expect(totals.body).toEqual({ totalUnits: 3, totalCost: 10999, sessionCount: 2 });
});

test("archiving hides a pass and unarchiving brings it back", async () => {
  const { body: pass } = await call("POST", "/class-passes", classPack);
  expect((await call("POST", `/class-passes/${pass.id}/archive`)).body.archived).toBe(true);
  expect((await call("POST", `/class-passes/${pass.id}/unarchive`)).body.archived).toBe(false);
});

test("nobody can see or change someone else's pass", async () => {
  const { body: pass } = await call("POST", "/class-passes", classPack);
  expect((await call("GET", "/class-passes", undefined, "ben")).body).toEqual([]);
  expect((await call("POST", `/class-passes/${pass.id}/check-in`, undefined, "ben")).status).toBe(404);
  expect((await call("DELETE", `/class-passes/${pass.id}`, undefined, "ben")).status).toBe(404);
  expect((await call("GET", "/class-passes", undefined, null)).status).toBe(401);
});

test("pass details stay out of the logs", async () => {
  const spies = (["log", "error"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  await call("POST", "/class-passes", { ...classPack, notes: "private note" });
  await call("POST", "/class-passes", { ...classPack, totalClasses: "private note" });
  const logged = JSON.stringify(spies.map((spy) => spy.mock.calls));
  spies.forEach((spy) => spy.mockRestore());
  expect(logged).not.toContain("private note");
  expect(logged).not.toContain("Sunrise Yoga");
});
