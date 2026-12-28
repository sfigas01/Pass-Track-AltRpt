export const DEFAULT_TAX_RATE = 13; // Ontario HST, in percent

// Thousandths of a percent, so 14.975% is exact and half cents round the same way every time.
const scale = 100_000;
const factor = (taxRate: number) => scale + Math.round(taxRate * 1000);

export const withTax = (cents: number, taxRate: number) => Math.round((cents * factor(taxRate)) / scale);

// Gives back exactly the amount that withTax was given.
export const beforeTax = (cents: number, taxRate: number) => Math.round((cents * scale) / factor(taxRate));

export const sessionCost = ({ units, freeUnits = 0, costPerUnit, taxRate }: { units: number; freeUnits?: number; costPerUnit: number; taxRate: number }) =>
  withTax(Math.round((units - freeUnits) * costPerUnit), taxRate);
