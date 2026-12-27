import { expect, test } from "vitest";
import { calendarYear, summarizeSpending, type SpendEntry } from "@shared/spending";

const entry = (day: string, amount: number, activity = "Golf"): SpendEntry =>
  ({ id: `${activity} ${day}`, day, activity, label: "", amount });

// The example from STE-358: golf runs over winter, with a $100 membership each November.
const golf = [
  entry("2025-11-01", 10000), entry("2025-12-31", 40000),
  entry("2026-01-01", 25000), entry("2026-03-20", 30000),
  entry("2026-11-01", 10000), entry("2026-12-31", 30000),
];

test("a year and a winter season each count every payment between their dates", () => {
  expect(summarizeSpending(golf, calendarYear(2026)).total).toBe(95000);
  expect(summarizeSpending(golf, { start: "2025-11-01", end: "2026-03-31" }).total).toBe(105000);
});

test("spending is grouped by activity, biggest first, newest entry first", () => {
  const summary = summarizeSpending([entry("2026-02-01", 5000, "Yoga"), ...golf], calendarYear(2026));
  expect(summary.total).toBe(100000);
  expect(summary.activities.map(({ name, total }) => [name, total])).toEqual([["Golf", 95000], ["Yoga", 5000]]);
  expect(summary.activities[0].entries[0].day).toBe("2026-12-31");
});

test("a year with nothing paid is zero", () => {
  expect(summarizeSpending(golf, calendarYear(2024))).toEqual({ total: 0, activities: [] });
});
