import type { ClassPass, UsageSession } from "./schema";

type Plan = Pick<ClassPass, "weeklyFreeUnits" | "weeklyFreeFrom">;
type Session = Pick<UsageSession, "id" | "units"> & { sessionDate: Date | string; createdAt: Date | string | null };

// Days are Ontario days, so the server and the phone agree on which week a late evening belongs to.
const ontarioDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" });
export const dayOf = (moment: Date | string) => ontarioDay.format(new Date(moment));

// The Monday that starts this day's week
export function weekOf(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

const time = (moment: Date | string | null) => (moment ? new Date(moment).getTime() : 0);
const tidy = (units: number) => Math.round(units * 1000) / 1000; // 2.1 - 2 is not quite 0.1

// How much of each session is free. The earliest sessions of a week use its free units first, and unused ones are lost.
export function shareFreeUnits({ weeklyFreeUnits, weeklyFreeFrom }: Plan, sessions: Session[]): Map<string, number> {
  const usedInWeek = new Map<string, number>();
  const free = new Map<string, number>();
  const inOrder = [...sessions].sort((a, b) =>
    time(a.sessionDate) - time(b.sessionDate) || time(a.createdAt) - time(b.createdAt) || a.id.localeCompare(b.id));

  for (const { id, sessionDate, units } of inOrder) {
    const day = dayOf(sessionDate);
    const used = usedInWeek.get(weekOf(day)) ?? 0;
    const share = weeklyFreeFrom && day >= weeklyFreeFrom ? tidy(Math.min(units, weeklyFreeUnits - used)) : 0;
    usedInWeek.set(weekOf(day), tidy(used + share));
    free.set(id, share);
  }
  return free;
}

export function freeUnitsLeft(plan: Plan, sessions: Session[], today: string): number {
  const free = shareFreeUnits(plan, sessions);
  return sessions
    .filter(({ sessionDate }) => weekOf(dayOf(sessionDate)) === weekOf(today))
    .reduce((left, { id }) => tidy(left - (free.get(id) ?? 0)), plan.weeklyFreeUnits);
}
