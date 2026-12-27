import type { ClassPass, Payment } from "@shared/schema";

export const singular = (unit: string) => unit.replace(/(?<=ss)es$|s$/, ""); // hours, sessions, visits or classes

export function paymentLabel(pass: ClassPass, { kind }: Payment): string {
  const firstPayment = pass.trackingType === "usage_based" ? "Membership" : "Class pack";
  return { purchase: firstPayment, extension: "Extension", renewal: "Renewal" }[kind];
}

export const plusTax = (taxRate: number) => (taxRate ? ` + ${taxRate}% tax` : "");
