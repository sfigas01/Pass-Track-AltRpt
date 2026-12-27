import type { Course, Payment, UsageSession } from "./schema";
import { beforeTax } from "./tax";

type Round = Pick<UsageSession, "balanceUsed" | "paidFrom">;

// A prepaid account holds the money loaded before tax, and each round takes off its price before tax.
export function prepaidBalance(
  payments: Pick<Payment, "amount" | "taxRate">[],
  rounds: Round[],
  freeRounds: number,
) {
  const loaded = payments.reduce((sum, { amount, taxRate }) => sum + beforeTax(amount, taxRate), 0);
  const used = rounds.reduce((sum, round) => sum + round.balanceUsed, 0);
  const freeUsed = rounds.filter((round) => round.paidFrom === "free").length;
  return { loaded, used, left: loaded - used, freeLeft: freeRounds - freeUsed };
}

// Fewer than two rounds left at the highest rate
export function isRunningLow(left: number, courses: Course[]): boolean {
  const highest = Math.max(0, ...courses.flatMap((course) => course.rates.map((rate) => rate.price)));
  return left < highest * 2;
}

export interface CourseUse {
  name: string;
  rounds: number;
  balanceUsed: number;
}

export function roundsByCourse(rounds: Pick<UsageSession, "course" | "balanceUsed">[]): CourseUse[] {
  const courses = new Map<string, CourseUse>();
  for (const { course, balanceUsed } of rounds) {
    const name = course ?? "Other";
    const total = courses.get(name) ?? { name, rounds: 0, balanceUsed: 0 };
    courses.set(name, { name, rounds: total.rounds + 1, balanceUsed: total.balanceUsed + balanceUsed });
  }
  return Array.from(courses.values()).sort((a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name));
}
