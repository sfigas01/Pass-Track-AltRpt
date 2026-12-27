import { addYears, format, parseISO } from "date-fns";
import type { SeasonInput } from "@shared/schema";

const nextYear = (day: string) => format(addYears(parseISO(day), 1), "yyyy-MM-dd");

// Moves the dates forward a year, and any year in the name: "Winter 2025–26" becomes "Winter 2026–27".
export function copyToNextYear({ name, startsOn, endsOn, activities }: SeasonInput): SeasonInput {
  return {
    name: name.replace(/\b(20\d\d)(?:([–/-])(\d\d))?\b/g, (_match, year, dash, end) =>
      `${Number(year) + 1}${dash ? dash + String((Number(end) + 1) % 100).padStart(2, "0") : ""}`),
    startsOn: nextYear(startsOn),
    endsOn: nextYear(endsOn),
    activities,
  };
}
