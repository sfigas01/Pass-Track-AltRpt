import type { Course } from "./schema";

export interface RateSheet {
  name: string;
  freeRounds: number;
  courses: Course[];
}

const course = (name: string, prices: Record<string, number>): Course => ({
  name,
  rates: Object.entries(prices).map(([rate, dollars]) => ({ name: rate, price: dollars * 100 })),
});

// Published price lists, before tax, so they don't have to be typed in.
export const RATE_SHEETS: RateSheet[] = [
  {
    name: "Kaneff 2027",
    freeRounds: 3,
    courses: [
      course("Lionhead", { "Prime time": 148, "After 2 PM": 121, "Twilight": 103, "Super twilight": 81 }),
      course("Royal Ontario", { "Prime time": 135, "After 2 PM": 112, "Twilight": 99, "Super twilight": 76 }),
      course("Carlisle", { "Prime time": 72, "After 2 PM": 72, "Twilight": 54, "Super twilight": 45 }),
      course("Royal Niagara", {
        "Prime time, Mon–Thu": 61, "Prime time, Fri–Sun": 70, "After 2 PM, Mon–Thu": 61, "After 2 PM, Fri–Sun": 70,
        "Twilight": 52, "Super twilight": 43,
      }),
      course("Century Pines", {
        "Prime time, Mon–Thu": 58, "Prime time, Fri–Sun": 68, "After 2 PM, Mon–Thu": 58, "After 2 PM, Fri–Sun": 68,
        "Twilight": 49, "Super twilight": 40,
      }),
    ],
  },
];
