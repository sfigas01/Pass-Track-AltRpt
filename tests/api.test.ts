import type { Server } from "http";
import type { AddressInfo } from "net";
import express from "express";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

vi.mock("../server/auth", () => import("./fake-auth"));

import { pool } from "../server/db";
import { registerRoutes } from "../server/routes";
import { RATE_SHEETS } from "@shared/rate-sheets";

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
  await pool.query("truncate users, class_passes, usage_sessions cascade");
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

test("a check-in keeps its date, and visits are listed newest first", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...classPack, totalClasses: 5 });
  const checkIn = (body?: unknown) => call("POST", `/class-passes/${pass.id}/check-in`, body);
  await checkIn({ visitedOn: "2025-12-20" });
  await checkIn();
  await checkIn({ visitedOn: "2026-01-10" });

  const { body: visits } = await call("GET", `/class-passes/${pass.id}/check-ins`);
  expect(visits.map((visit: any) => visit.visitedOn)).toEqual([new Date().toISOString().slice(0, 10), "2026-01-10", "2025-12-20"]);

  expect((await checkIn({ visitedOn: "2999-01-01" })).status).toBe(400);
  expect((await call("GET", `/class-passes/${pass.id}`)).body.remainingClasses).toBe(2);
});

test("check-ins at the same moment all count, and never go below zero", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...classPack, totalClasses: 5 });
  const results = await Promise.all(Array.from({ length: 8 }, () => call("POST", `/class-passes/${pass.id}/check-in`)));
  expect(results.filter((result) => result.status === 200)).toHaveLength(5);
  expect((await call("GET", `/class-passes/${pass.id}`)).body.remainingClasses).toBe(0);
  expect((await call("GET", `/class-passes/${pass.id}/check-ins`)).body).toHaveLength(5);
});

test("extending adds classes and converts dollars to cents", async () => {
  const { body: pass } = await call("POST", "/class-passes", classPack);
  await call("POST", `/class-passes/${pass.id}/check-in`);
  const { body } = await call("POST", `/class-passes/${pass.id}/extend`, { additionalClasses: 5, additionalCost: 49.99 });
  expect(body).toMatchObject({ totalClasses: 7, remainingClasses: 6, cost: 22999 });
});

test("a November purchase and a January extension count in different years", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...classPack, paidOn: "2025-11-10" });
  expect(pass.purchaseDate).toBe("2025-11-10T12:00:00.000Z");
  await call("POST", `/class-passes/${pass.id}/extend`, { additionalClasses: 5, additionalCost: 50, paidOn: "2026-01-05" });

  const { body: payments } = await call("GET", `/class-passes/${pass.id}/payments`);
  expect(payments).toMatchObject([
    { kind: "purchase", amount: 18000, paidOn: "2025-11-10" },
    { kind: "extension", amount: 5000, paidOn: "2026-01-05" },
  ]);
  expect((await call("GET", `/class-passes/${pass.id}`)).body.cost).toBe(23000);
});

test("renewing a membership adds a payment and updates the fee", async () => {
  const membership = { ...golf, cost: 10000, membershipFee: 10000, membershipPeriod: "yearly", paidOn: "2024-11-01" };
  const { body: pass } = await call("POST", "/class-passes", membership);
  const { body } = await call("POST", `/class-passes/${pass.id}/renew`, { amount: 12000, paidOn: "2025-11-01" });
  expect(body).toMatchObject({ membershipFee: 12000, cost: 22000 });
  expect((await call("GET", `/class-passes/${pass.id}/payments`)).body).toMatchObject([
    { kind: "purchase", amount: 10000, paidOn: "2024-11-01" },
    { kind: "renewal", amount: 12000, paidOn: "2025-11-01" },
  ]);

  const { body: noMembership } = await call("POST", "/class-passes", golf);
  expect((await call("POST", `/class-passes/${noMembership.id}/renew`, { amount: 100 })).status).toBe(400);
});

test("a payment with no date counts today, and impossible dates are refused", async () => {
  const { body: pass } = await call("POST", "/class-passes", classPack);
  const { body: payments } = await call("GET", `/class-passes/${pass.id}/payments`);
  expect(payments).toMatchObject([{ paidOn: new Date().toISOString().slice(0, 10) }]);

  for (const paidOn of ["2025-02-30", "0025-11-10", "2999-01-01", "yesterday"]) {
    expect((await call("POST", "/class-passes", { ...classPack, paidOn })).status, paidOn).toBe(400);
  }
});

test("spending covers every pass, archived ones too, and nobody else's", async () => {
  const { body: pack } = await call("POST", "/class-passes", { ...classPack, paidOn: "2025-11-10" });
  const { body: pass } = await call("POST", "/class-passes", golf);
  await call("POST", "/usage-sessions", { passId: pass.id, units: 1 });
  await call("POST", `/class-passes/${pack.id}/archive`);

  const { body } = await call("GET", "/class-passes/spending");
  expect(body.payments).toMatchObject([{ passId: pack.id, amount: 18000, paidOn: "2025-11-10" }]);
  expect(body.sessions).toMatchObject([{ passId: pass.id, cost: 4999 }]);
  expect((await call("GET", "/class-passes/spending", undefined, "ben")).body).toEqual({ payments: [], sessions: [] });
});

test("nothing is recorded as a payment when nothing was paid", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...classPack, cost: 0 });
  await call("POST", `/class-passes/${pass.id}/extend`, { additionalClasses: 1, additionalCost: 0 });
  expect((await call("GET", `/class-passes/${pass.id}/payments`)).body).toEqual([]);
});

test("a pass's cost always matches its payments", async () => {
  const { body: pass } = await call("POST", "/class-passes", classPack);
  await call("PUT", `/class-passes/${pass.id}`, { cost: 1, notes: "edited" });
  await Promise.all(Array.from({ length: 5 }, () =>
    call("POST", `/class-passes/${pass.id}/extend`, { additionalClasses: 1, additionalCost: 10 })));

  const { body } = await call("GET", `/class-passes/${pass.id}`);
  expect(body).toMatchObject({ cost: 23000, totalClasses: 7, remainingClasses: 7, notes: "edited" });
  const { body: payments } = await call("GET", `/class-passes/${pass.id}/payments`);
  expect(payments).toHaveLength(6);
  expect(payments.reduce((sum: number, p: any) => sum + p.amount, 0)).toBe(23000);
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
  expect((await call("POST", `/class-passes/${pass.id}/extend`, { additionalClasses: 1, additionalCost: 1 }, "ben")).status).toBe(404);
  expect((await call("GET", `/class-passes/${pass.id}/payments`, undefined, "ben")).body).toEqual([]);
  expect((await call("GET", `/class-passes/${pass.id}/check-ins`, undefined, "ben")).body).toEqual([]);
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

const winter = { name: "Winter golf", startsOn: "2025-11-01", endsOn: "2026-03-31", activities: ["Golf Simulator"] };

test("a season can be created, edited and deleted without touching passes", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...golf, cost: 10000 });
  const { status, body: season } = await call("POST", "/seasons", winter);
  expect(status).toBe(201);

  const longer = { ...winter, endsOn: "2026-04-15" };
  expect((await call("PUT", `/seasons/${season.id}`, longer)).body).toMatchObject(longer);
  expect((await call("GET", "/seasons")).body).toMatchObject([longer]);

  expect((await call("DELETE", `/seasons/${season.id}`)).status).toBe(204);
  expect((await call("GET", "/seasons")).body).toEqual([]);
  expect((await call("GET", `/class-passes/${pass.id}/payments`)).body).toHaveLength(1);
});

test("a season needs an activity and dates in order, and can't overlap another", async () => {
  expect((await call("POST", "/seasons", { ...winter, activities: [] })).status).toBe(400);
  expect((await call("POST", "/seasons", { ...winter, endsOn: "2025-10-31" })).status).toBe(400);

  await call("POST", "/seasons", winter);
  const { body: next } = await call("POST", "/seasons", { ...winter, startsOn: "2026-11-01", endsOn: "2027-03-31" });
  expect((await call("POST", "/seasons", { ...winter, name: "Again" })).status).toBe(409);
  expect((await call("PUT", `/seasons/${next.id}`, winter)).status).toBe(409);
});

test("seasons are private", async () => {
  const { body: season } = await call("POST", "/seasons", winter);
  expect((await call("GET", "/seasons", undefined, "ben")).body).toEqual([]);
  expect((await call("PUT", `/seasons/${season.id}`, winter, "ben")).status).toBe(404);
  expect((await call("DELETE", `/seasons/${season.id}`, undefined, "ben")).status).toBe(404);
  expect((await call("POST", "/seasons", winter, "ben")).status).toBe(201);
  expect((await call("GET", "/seasons", undefined, null)).status).toBe(401);
});

test("correcting a session recalculates its cost, and deleting it removes it", async () => {
  const { body: pass } = await call("POST", "/class-passes", golf);
  const { body: session } = await call("POST", "/usage-sessions", { passId: pass.id, units: 1 });
  const correction = { sessionDate: "2025-12-20T17:00:00.000Z", units: 2.5, costPerUnit: 4000, notes: "Range" };

  expect((await call("PUT", `/usage-sessions/${session.id}`, correction)).body).toMatchObject({ ...correction, cost: 10000 });
  expect((await call("PUT", `/usage-sessions/${session.id}`, { ...correction, units: 0 })).status).toBe(400);
  expect((await call("DELETE", `/usage-sessions/${session.id}`)).status).toBe(204);
  expect((await call("GET", `/class-passes/${pass.id}/sessions`)).body).toEqual([]);
});

test("correcting a payment keeps the pass's cost and membership fee in step", async () => {
  const membership = { ...golf, cost: 8000, membershipFee: 8000, membershipPeriod: "yearly", paidOn: "2025-11-10" };
  const { body: pass } = await call("POST", "/class-passes", membership);
  await call("POST", `/class-passes/${pass.id}/renew`, { amount: 9000, paidOn: "2026-11-10" });
  const { body: [first, renewal] } = await call("GET", `/class-passes/${pass.id}/payments`);
  const saved = async () => (await call("GET", `/class-passes/${pass.id}`)).body;

  expect((await call("PUT", `/payments/${first.id}`, { amount: 7000, paidOn: "2025-10-01" })).body).toMatchObject({ amount: 7000, paidOn: "2025-10-01" });
  expect(await saved()).toMatchObject({ cost: 16000, membershipFee: 9000, purchaseDate: "2025-10-01T12:00:00.000Z" });

  await call("PUT", `/payments/${renewal.id}`, { amount: 9500, paidOn: "2026-11-10" });
  expect(await saved()).toMatchObject({ cost: 16500, membershipFee: 9500, purchaseDate: "2025-10-01T12:00:00.000Z" });
  expect((await call("PUT", `/payments/${renewal.id}`, { amount: 0, paidOn: "2026-11-10" })).status).toBe(400);
});

test("nobody else can correct or delete your sessions and payments", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...golf, cost: 8000 });
  const { body: session } = await call("POST", "/usage-sessions", { passId: pass.id, units: 1 });
  const { body: [payment] } = await call("GET", `/class-passes/${pass.id}/payments`);
  const correction = { sessionDate: "2025-12-20T17:00:00.000Z", units: 2, costPerUnit: 1, notes: "" };

  expect((await call("PUT", `/usage-sessions/${session.id}`, correction, "ben")).status).toBe(404);
  expect((await call("DELETE", `/usage-sessions/${session.id}`, undefined, "ben")).status).toBe(404);
  expect((await call("PUT", `/payments/${payment.id}`, { amount: 1, paidOn: "2025-12-20" }, "ben")).status).toBe(404);
  expect((await call("GET", "/class-passes/spending")).body).toEqual({ payments: [payment], sessions: [session] });
});

test("prices are entered before tax and saved with it", async () => {
  const membership = { ...golf, costPerUnit: 5000, cost: 8000, membershipFee: 8000, membershipPeriod: "yearly", taxRate: 13, paidOn: "2025-11-10" };
  const { body: pass } = await call("POST", "/class-passes", membership);
  expect(pass).toMatchObject({ cost: 9040, membershipFee: 9040, costPerUnit: 5000, taxRate: 13 });

  // A session uses the pass's rate unless it was somewhere else.
  const session = { passId: pass.id, units: 2 };
  expect((await call("POST", "/usage-sessions", session)).body).toMatchObject({ cost: 11300, taxRate: 13 });
  const { body: away } = await call("POST", "/usage-sessions", { ...session, taxRate: 5 });
  expect(away).toMatchObject({ cost: 10500, taxRate: 5 });
  const correction = { sessionDate: "2025-12-20T17:00:00.000Z", units: 1, costPerUnit: 5000, taxRate: 0, notes: "" };
  expect((await call("PUT", `/usage-sessions/${away.id}`, correction)).body.cost).toBe(5000);

  await call("POST", `/class-passes/${pass.id}/renew`, { amount: 10000, taxRate: 15, paidOn: "2026-11-10" });
  const { body: [first, renewal] } = await call("GET", `/class-passes/${pass.id}/payments`);
  expect([first, renewal]).toMatchObject([{ amount: 9040, taxRate: 13 }, { amount: 11500, taxRate: 15 }]);
  await call("PUT", `/payments/${renewal.id}`, { amount: 10000, taxRate: 13, paidOn: "2026-11-10" });
  expect((await call("GET", `/class-passes/${pass.id}`)).body).toMatchObject({ cost: 20340, membershipFee: 11300, taxRate: 13 });

  const { body: pack } = await call("POST", "/class-passes", { ...classPack, taxRate: 13 });
  const extension = { additionalClasses: 1, additionalCost: 10, taxRate: 13 };
  expect((await call("POST", `/class-passes/${pack.id}/extend`, extension)).body.cost).toBe(20340 + 1130);
  expect((await call("POST", "/class-passes", { ...classPack, taxRate: 40 })).status).toBe(400);
});

const prepaid = { trackingType: "prepaid", studioName: "Prepaid Golf", cost: 20000, taxRate: 13, freeRounds: 1, paidOn: "2026-04-01" };
const round = { sessionDate: "2026-05-02T16:00:00.000Z", course: "Lakeside", rateName: "Regular", price: 12000, taxRate: 13, paidFrom: "balance" };

test("a prepaid round uses the balance, a free round, or is paid extra", async () => {
  const { body: pass } = await call("POST", "/class-passes", prepaid);
  const play = (changes = {}) => call("POST", `/class-passes/${pass.id}/rounds`, { ...round, ...changes });
  expect(pass).toMatchObject({ cost: 22600, freeRounds: 1, courses: [] });

  const { body: first } = await play();
  expect(first).toMatchObject({ balanceUsed: 12000, cost: 0, course: "Lakeside", rateName: "Regular" });
  expect((await play()).status).toBe(409); // $80 left, $120 round
  expect((await play({ paidFrom: "free" })).body).toMatchObject({ balanceUsed: 0, cost: 0 });
  expect((await play({ paidFrom: "free" })).status).toBe(409);
  expect((await play({ paidFrom: "extra" })).body).toMatchObject({ balanceUsed: 0, cost: 13560 });

  await call("POST", `/class-passes/${pass.id}/renew`, { amount: 5000, taxRate: 13, paidOn: "2026-06-01" });
  expect((await play()).status).toBe(201); // $130 left after adding $50
  expect((await call("GET", `/class-passes/${pass.id}/payments`)).body).toMatchObject([{ amount: 22600 }, { amount: 5650, kind: "top_up" }]);

  // $10 left: a round can be corrected within its own price, and deleting one gives the money back.
  expect((await call("PUT", `/rounds/${first.id}`, { ...round, price: 13000 })).body.balanceUsed).toBe(13000);
  expect((await call("PUT", `/rounds/${first.id}`, { ...round, price: 13001 })).status).toBe(409);
  await call("DELETE", `/usage-sessions/${first.id}`);
  expect((await play()).status).toBe(201);
});

test("every built-in rate sheet can be saved", async () => {
  const { body: pass } = await call("POST", "/class-passes", prepaid);
  for (const { freeRounds, courses } of RATE_SHEETS) {
    expect((await call("PUT", `/class-passes/${pass.id}/courses`, { freeRounds, courses })).body).toMatchObject({ freeRounds, courses });
  }
});

test("two rounds at the same moment can't use the same balance", async () => {
  const { body: pass } = await call("POST", "/class-passes", prepaid);
  const results = await Promise.all([1, 2, 3].map(() => call("POST", `/class-passes/${pass.id}/rounds`, round)));
  expect(results.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
});

test("prepaid courses and rounds are private, and rounds only fit prepaid passes", async () => {
  const { body: pass } = await call("POST", "/class-passes", prepaid);
  const { body: played } = await call("POST", `/class-passes/${pass.id}/rounds`, round);
  const courses = { freeRounds: 3, courses: [{ name: "Lakeside", rates: [{ name: "Regular", price: 12000 }, { name: "Evening", price: 9000 }] }] };

  expect((await call("PUT", `/class-passes/${pass.id}/courses`, courses, "ben")).status).toBe(404);
  expect((await call("PUT", `/class-passes/${pass.id}/courses`, courses)).body).toMatchObject(courses);
  expect((await call("PUT", `/class-passes/${pass.id}/courses`, { ...courses, courses: [courses.courses[0], courses.courses[0]] })).status).toBe(400);
  expect((await call("POST", `/class-passes/${pass.id}/rounds`, round, "ben")).status).toBe(404);
  expect((await call("PUT", `/rounds/${played.id}`, round, "ben")).status).toBe(404);

  const correction = { sessionDate: round.sessionDate, units: 1, costPerUnit: 1, notes: "" };
  expect((await call("PUT", `/usage-sessions/${played.id}`, correction)).status).toBe(404);
  const { body: hourly } = await call("POST", "/class-passes", golf);
  expect((await call("POST", `/class-passes/${hourly.id}/rounds`, round)).status).toBe(404);
});

test("tax is added only to the chosen entries that have none, and only once", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...golf, costPerUnit: 5000, cost: 8000, membershipFee: 8000, membershipPeriod: "yearly" });
  const { body: chosen } = await call("POST", "/usage-sessions", { passId: pass.id, units: 1 });
  const { body: left } = await call("POST", "/usage-sessions", { passId: pass.id, units: 1 });
  const { body: taxed } = await call("POST", "/usage-sessions", { passId: pass.id, units: 1, taxRate: 5 });
  const { body: [payment] } = await call("GET", `/class-passes/${pass.id}/payments`);
  const selection = { taxRate: 13, paymentIds: [payment.id], sessionIds: [chosen.id, taxed.id], passIds: [pass.id] };
  const costs = async () => {
    const { body } = await call("GET", "/class-passes/spending");
    return [body.payments[0].amount, ...[chosen, left, taxed].map(({ id }) => body.sessions.find((session: any) => session.id === id).cost)];
  };

  expect((await call("POST", "/class-passes/add-tax", selection, "ben")).status).toBe(204);
  expect(await costs()).toEqual([8000, 5000, 5000, 5250]);

  for (let sent = 0; sent < 2; sent++) {
    expect((await call("POST", "/class-passes/add-tax", selection)).status).toBe(204);
    expect(await costs()).toEqual([9040, 5650, 5000, 5250]);
  }
  expect((await call("GET", `/class-passes/${pass.id}`)).body).toMatchObject({ cost: 9040, membershipFee: 9040, taxRate: 13, costPerUnit: 5000 });
  expect((await call("POST", "/class-passes/add-tax", { ...selection, taxRate: 0 })).status).toBe(400);
});

// December 21, 2026 is a Monday.
test("a week's free hours are used first, and every change works the week out again", async () => {
  const { body: pass } = await call("POST", "/class-passes", {
    ...golf, costPerUnit: 5000, cost: 50000, membershipFee: 50000, membershipPeriod: "yearly", taxRate: 13, weeklyFreeUnits: 2, paidOn: "2026-12-01",
  });
  expect(pass).toMatchObject({ weeklyFreeUnits: 2, weeklyFreeFrom: "2026-12-01" });
  const log = async (sessionDate: string, units: number) => (await call("POST", "/usage-sessions", { passId: pass.id, units, sessionDate })).body;
  const charged = async () => {
    const { body } = await call("GET", `/class-passes/${pass.id}/sessions`);
    return body.map((session: any) => [session.freeUnits, session.cost]);
  };

  // 3 hours in one week costs exactly 1 hour
  const wednesday = await log("2026-12-23T17:00:00Z", 3);
  expect(wednesday).toMatchObject({ freeUnits: 2, cost: 5650 });

  // 9 PM on Sunday in Ontario is already Monday in UTC, but belongs to the old week
  await log("2026-12-28T02:00:00Z", 1);
  await log("2026-12-28T17:00:00Z", 1.5);
  expect(await charged()).toEqual([[2, 5650], [0, 5650], [1.5, 0]]);

  // An earlier session in the week takes the free hours first
  const monday = await log("2026-12-21T17:00:00Z", 0.5);
  expect(await charged()).toEqual([[0.5, 0], [1.5, 8475], [0, 5650], [1.5, 0]]);
  await call("PUT", `/usage-sessions/${monday.id}`, { sessionDate: "2026-12-14T17:00:00Z", units: 0.5, costPerUnit: 5000, taxRate: 13, notes: "" });
  expect(await charged()).toEqual([[0.5, 0], [2, 5650], [0, 5650], [1.5, 0]]);
  await call("DELETE", `/usage-sessions/${wednesday.id}`);
  expect(await charged()).toEqual([[0.5, 0], [1, 0], [1.5, 0]]);
});

test("free hours can be added to an existing pass from a chosen day", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...golf, costPerUnit: 5000 });
  for (const sessionDate of ["2026-12-15T17:00:00Z", "2026-12-22T17:00:00Z"]) {
    await call("POST", "/usage-sessions", { passId: pass.id, units: 3, sessionDate });
  }
  const costs = async () => (await call("GET", `/class-passes/${pass.id}/sessions`)).body.map((session: any) => session.cost);
  const plan = { weeklyFreeUnits: 2, weeklyFreeFrom: "2026-12-21" };
  const set = (change = {}, user = "ana") => call("PUT", `/class-passes/${pass.id}/weekly-free`, { ...plan, ...change }, user);

  expect((await set({}, "ben")).status).toBe(404);
  expect(await costs()).toEqual([15000, 15000]);
  expect((await set()).body).toMatchObject(plan);
  expect(await costs()).toEqual([15000, 5000]);
  expect((await set({ weeklyFreeUnits: -1 })).status).toBe(400);
  await set({ weeklyFreeUnits: 0 });
  expect(await costs()).toEqual([15000, 15000]);
});

test("two sessions at the same moment can't use the same free hours", async () => {
  const { body: pass } = await call("POST", "/class-passes", { ...golf, costPerUnit: 5000, weeklyFreeUnits: 2, paidOn: "2026-12-01" });
  await Promise.all([1, 2, 3].map(() => call("POST", "/usage-sessions", { passId: pass.id, units: 2, sessionDate: "2026-12-23T17:00:00Z" })));
  expect((await call("GET", `/class-passes/${pass.id}/analytics`)).body.totalCost).toBe(20000);
});
