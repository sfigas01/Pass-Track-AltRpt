import type { ClassPass, Season, SeasonInput } from "./schema";

// One amount of money on one calendar day. Days are YYYY-MM-DD, so they compare as text.
export interface SpendEntry {
  id: string;
  passId: string;
  day: string;
  activity: string;
  label: string;
  amount: number; // in cents
  used?: { units: number; unitType: string }; // pay-per-use sessions only
}

// Both ends are included.
export interface Period {
  start: string;
  end: string;
}

export interface ActivitySpend {
  name: string;
  total: number;
  entries: SpendEntry[];
  // Everything paid divided by the time used, so membership fees are part of the rate
  allIn?: { units: number; unitType: string; costPerUnit: number };
}

export const calendarYear = (year: number): Period => ({ start: `${year}-01-01`, end: `${year}-12-31` });

// Undefined when nothing was used, or when hours and visits are mixed.
function allInRate({ total, entries }: ActivitySpend): ActivitySpend["allIn"] {
  const used = entries.flatMap((entry) => entry.used ?? []);
  const units = used.reduce((sum, session) => sum + session.units, 0);
  if (!units || used.some((session) => session.unitType !== used[0].unitType)) return undefined;
  return { units, unitType: used[0].unitType, costPerUnit: Math.round(total / units) };
}

// Money counts on the day it was paid. Biggest activity first, newest entry first.
// Leaving out `only` includes every activity.
export function summarizeSpending(entries: SpendEntry[], { start, end }: Period, only?: string[]): { total: number; activities: ActivitySpend[] } {
  const activities = new Map<string, ActivitySpend>();
  for (const entry of entries) {
    if (entry.day < start || entry.day > end || (only && !only.includes(entry.activity))) continue;
    const activity = activities.get(entry.activity) ?? { name: entry.activity, total: 0, entries: [] };
    activity.total += entry.amount;
    activity.entries.push(entry);
    activities.set(entry.activity, activity);
  }

  const sorted = Array.from(activities.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  for (const activity of sorted) {
    activity.entries.sort((a, b) => b.day.localeCompare(a.day));
    activity.allIn = allInRate(activity);
  }
  return { total: sorted.reduce((sum, activity) => sum + activity.total, 0), activities: sorted };
}

// The first season that shares a day and an activity with this one. A payment there would count twice.
export function overlappingSeason<T extends SeasonInput>(season: SeasonInput, others: T[]): T | undefined {
  return others.find((other) =>
    season.startsOn <= other.endsOn && other.startsOn <= season.endsOn &&
    season.activities.some((activity) => other.activities.includes(activity)));
}

// The season to show first: the one happening on this day, otherwise the latest.
export function currentSeason(seasons: Season[], day: string): Season | undefined {
  return seasons.find((season) => season.startsOn <= day && day <= season.endsOn) ?? seasons[0];
}

// Passes that take further payments: prepaid ones, and memberships that come round again. Some passes have a fee but no period saved.
export function canRenew(pass: Pick<ClassPass, "trackingType" | "membershipFee" | "membershipPeriod">): boolean {
  if (pass.trackingType === "prepaid") return true;
  return pass.trackingType === "usage_based" && !!pass.membershipFee && pass.membershipPeriod !== "one_time";
}
