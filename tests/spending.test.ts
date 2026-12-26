import { expect, test } from "vitest";
import { totalPassCost } from "@shared/spending";

test("total pass cost adds passes in cents and skips archived ones", () => {
  expect(totalPassCost([])).toBe(0);
  expect(totalPassCost([
    { cost: 18000, archived: false },
    { cost: 1999, archived: false },
    { cost: 50000, archived: true },
  ])).toBe(19999);
});
