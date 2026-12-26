import type { ClassPass } from "./schema";

// Purchase cost, in cents, of every pass that isn't archived.
export function totalPassCost(passes: Pick<ClassPass, "cost" | "archived">[]): number {
  return passes
    .filter((pass) => !pass.archived)
    .reduce((sum, pass) => sum + pass.cost, 0);
}
