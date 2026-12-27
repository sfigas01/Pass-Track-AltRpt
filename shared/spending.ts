import type { ClassPass } from "./schema";

// One amount of money on one calendar day. Days are YYYY-MM-DD, so they compare as text.
export interface SpendEntry {
  id: string;
  day: string;
  activity: string;
  label: string;
  amount: number; // in cents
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
}

export const calendarYear = (year: number): Period => ({ start: `${year}-01-01`, end: `${year}-12-31` });

// Money counts on the day it was paid. Biggest activity first, newest entry first.
export function summarizeSpending(entries: SpendEntry[], { start, end }: Period): { total: number; activities: ActivitySpend[] } {
  const activities = new Map<string, ActivitySpend>();
  for (const entry of entries) {
    if (entry.day < start || entry.day > end) continue;
    const activity = activities.get(entry.activity) ?? { name: entry.activity, total: 0, entries: [] };
    activity.total += entry.amount;
    activity.entries.push(entry);
    activities.set(entry.activity, activity);
  }

  const sorted = Array.from(activities.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  for (const activity of sorted) activity.entries.sort((a, b) => b.day.localeCompare(a.day));
  return { total: sorted.reduce((sum, activity) => sum + activity.total, 0), activities: sorted };
}

// Membership fees that come round again. Some passes have a fee but no period saved.
export function canRenew(pass: Pick<ClassPass, "trackingType" | "membershipFee" | "membershipPeriod">): boolean {
  return pass.trackingType === "usage_based" && !!pass.membershipFee && pass.membershipPeriod !== "one_time";
}
