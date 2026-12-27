import { expect, test } from "vitest";
import { calendarYear, currentSeason, overlappingSeason, summarizeSpending, type SpendEntry } from "@shared/spending";
import type { Season } from "@shared/schema";
import { isRunningLow, prepaidBalance, roundsByCourse } from "@shared/balance";
import { beforeTax, withTax } from "@shared/tax";
import { copyToNextYear } from "../client/src/lib/seasons";

const entry = (day: string, amount: number, activity = "Golf"): SpendEntry =>
  ({ id: `${activity} ${day}`, passId: activity, day, activity, label: "", amount });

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

test("a season counts only its own activities", () => {
  const entries = [...golf, entry("2026-01-05", 7000, "Yoga")];
  const winter = { start: "2025-11-01", end: "2026-03-31" };
  expect(summarizeSpending(entries, winter, ["Golf"]).total).toBe(105000);
});

test("the all-in rate spreads the membership fee over the hours used", () => {
  const hours = (day: string, units: number, unitType = "hours") => ({ ...entry(day, units * 5000), used: { units, unitType } });
  const rate = (entries: SpendEntry[]) => summarizeSpending(entries, calendarYear(2026)).activities[0].allIn;
  const membership = entry("2026-01-01", 10000);

  expect(rate([membership, hours("2026-01-02", 1.5), hours("2026-01-03", 2.5)])).toEqual({ units: 4, unitType: "hours", costPerUnit: 7500 });
  expect(rate([membership])).toBeUndefined();
  expect(rate([hours("2026-01-02", 1), hours("2026-01-03", 1, "visits")])).toBeUndefined();
});

const winter = { id: "w", name: "Winter 2025–26", startsOn: "2025-11-01", endsOn: "2026-03-31", activities: ["Golf"] } as Season;

test("seasons overlap when they share a day and an activity", () => {
  expect(overlappingSeason({ ...winter, startsOn: "2026-03-31", endsOn: "2026-05-01" }, [winter])).toBe(winter);
  expect(overlappingSeason({ ...winter, startsOn: "2026-04-01", endsOn: "2026-05-01" }, [winter])).toBeUndefined();
  expect(overlappingSeason({ ...winter, activities: ["Yoga"] }, [winter])).toBeUndefined();
});

test("the season happening today is shown first, otherwise the latest", () => {
  const next = { ...winter, id: "n", startsOn: "2026-11-01", endsOn: "2027-03-31" };
  expect(currentSeason([next, winter], "2026-01-10")).toBe(winter);
  expect(currentSeason([next, winter], "2026-07-01")).toBe(next);
  expect(currentSeason([], "2026-07-01")).toBeUndefined();
});

test("copying a season moves its dates and the years in its name", () => {
  expect(copyToNextYear(winter)).toEqual({ name: "Winter 2026–27", startsOn: "2026-11-01", endsOn: "2027-03-31", activities: ["Golf"] });
  expect(copyToNextYear({ ...winter, name: "12-week term 2025" }).name).toBe("12-week term 2026");
});

test("tax is added to the cent, and the price before tax can be worked back", () => {
  expect(withTax(200000, 13)).toBe(226000);
  expect(withTax(50, 13)).toBe(57); // 56.5 cents rounds up
  expect(withTax(10000, 14.975)).toBe(11498);
  expect(withTax(5000, 0)).toBe(5000);
  for (const rate of [0, 5, 13, 14.975, 15]) {
    for (let cents = 0; cents < 30_000; cents += 7) expect(beforeTax(withTax(cents, rate), rate)).toBe(cents);
  }
});

test("a prepaid balance is counted before tax, and warns below two rounds at the highest rate", () => {
  const rounds = [
    { course: "A", balanceUsed: 14800, paidFrom: "balance" as const },
    { course: "B", balanceUsed: 5100, paidFrom: "balance" as const },
    { course: "A", balanceUsed: 0, paidFrom: "free" as const },
  ];
  expect(prepaidBalance([{ amount: 226000, taxRate: 13 }], rounds, 3)).toEqual({ loaded: 200000, used: 19900, left: 180100, freeLeft: 2 });
  expect(roundsByCourse(rounds)).toEqual([{ name: "A", rounds: 2, balanceUsed: 14800 }, { name: "B", rounds: 1, balanceUsed: 5100 }]);

  const courses = [{ name: "A", rates: [{ name: "Regular", price: 14800 }, { name: "Evening", price: 11200 }] }];
  expect([29600, 29599].map((left) => isRunningLow(left, courses))).toEqual([false, true]);
  expect(isRunningLow(0, [])).toBe(false);
});
