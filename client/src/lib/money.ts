export const dollars = (cents: number | null) =>
  ((cents ?? 0) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

// What someone typed, as cents or a rate. Anything unfinished counts as zero.
export const toCents = (typed: string) => Math.round((parseFloat(typed) || 0) * 100);
export const toRate = (typed: string) => parseFloat(typed) || 0;
