import type { ClassPass } from "./schema";

// Amount paid, in cents, for every pass that isn't archived.
export function totalPassCost(passes: Pick<ClassPass, "cost" | "archived">[]): number {
  return passes
    .filter((pass) => !pass.archived)
    .reduce((sum, pass) => sum + pass.cost, 0);
}

// Membership fees that come round again. Some passes have a fee but no period saved.
export function canRenew(pass: Pick<ClassPass, "trackingType" | "membershipFee" | "membershipPeriod">): boolean {
  return pass.trackingType === "usage_based" && !!pass.membershipFee && pass.membershipPeriod !== "one_time";
}
