import type { ClassPass, PaidFrom, Payment } from "@shared/schema";

export const paidFromLabels: Record<PaidFrom, string> = { balance: "Balance", free: "Free round", extra: "Paid extra" };

export const singular = (unit: string) => unit.replace(/(?<=ss)es$|s$/, ""); // hours, sessions, visits or classes

export function paymentLabel(pass: ClassPass, { kind }: Payment): string {
  const firstPayment = { usage_based: "Membership", prepaid: "Money loaded" }[pass.trackingType] ?? "Class pack";
  return { purchase: firstPayment, extension: "Extension", renewal: "Renewal", top_up: "Money added" }[kind];
}

export const plusTax = (taxRate: number) => (taxRate ? ` + ${taxRate}% tax` : "");
