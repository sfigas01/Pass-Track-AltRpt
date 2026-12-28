import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, boolean, index, jsonb, doublePrecision, date, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// A place a prepaid pass can be used, with its prices before tax in cents.
export interface Course {
  name: string;
  rates: { name: string; price: number }[];
}

// How a session was paid for. Money already loaded isn't spent twice, so only "extra" has a cost.
export const PAID_FROM = ["balance", "free", "extra"] as const;
export type PaidFrom = (typeof PAID_FROM)[number];

// Session storage table - used by express-session (connect-pg-simple)
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// User storage table - one row per login email
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").unique(),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const classPasses = pgTable("class_passes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  studioName: text("studio_name").notNull(),
  trackingType: text("tracking_type").notNull().default('class_pack'), // 'class_pack', 'usage_based' or 'prepaid'
  
  // Class pack fields (only used when trackingType = 'class_pack')
  totalClasses: integer("total_classes"),
  remainingClasses: integer("remaining_classes"),
  
  // Usage-based fields (only used when trackingType = 'usage_based')
  unitType: text("unit_type"), // e.g., 'hours', 'sessions', 'visits'
  costPerUnit: integer("cost_per_unit"), // cost per hour/session in cents, before tax
  membershipFee: integer("membership_fee"), // yearly/monthly membership fee in cents, tax included
  membershipPeriod: text("membership_period"), // 'yearly', 'monthly', 'one_time'
  weeklyFreeUnits: doublePrecision("weekly_free_units").notNull().default(0), // included each week from Monday, see shared/free-units.ts
  weeklyFreeFrom: date("weekly_free_from"), // first day they count; earlier sessions are charged in full
  
  // Prepaid fields (only used when trackingType = 'prepaid'). The balance is worked out in shared/balance.ts.
  freeRounds: integer("free_rounds").notNull().default(0),
  courses: jsonb("courses").$type<Course[]>().notNull().default([]),

  purchaseDate: timestamp("purchase_date").notNull(),
  expirationDate: timestamp("expiration_date"),
  taxRate: doublePrecision("tax_rate").notNull().default(0), // percent added to its prices; 0 when they already include tax
  cost: integer("cost").notNull(), // total paid for this pass in cents; always equals the sum of its payments
  notes: text("notes"),
  archived: boolean("archived").notNull().default(false),
});

// Money paid for a pass, one row per payment. Pay-per-use sessions keep their own dates and costs.
export const payments = pgTable(
  "payments",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    passId: varchar("pass_id").notNull().references(() => classPasses.id, { onDelete: 'cascade' }),
    kind: text("kind").$type<'purchase' | 'extension' | 'renewal' | 'top_up'>().notNull(),
    amount: integer("amount").notNull(), // in cents, tax included
    taxRate: doublePrecision("tax_rate").notNull().default(0), // percent; 0 also covers payments from before tax was recorded
    paidOn: date("paid_on").notNull(), // calendar day as YYYY-MM-DD, so it can't shift with the time zone
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("payments_pass_id_idx").on(table.passId)],
);

// Visits made with a class pack, one row per check-in. Visits from before this table existed
// are only known as a count: totalClasses - remainingClasses - the number of rows here.
export const checkIns = pgTable(
  "check_ins",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    passId: varchar("pass_id").notNull().references(() => classPasses.id, { onDelete: 'cascade' }),
    visitedOn: date("visited_on").notNull(), // calendar day as YYYY-MM-DD
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("check_ins_pass_id_idx").on(table.passId)],
);

// Usage sessions for usage-based tracking, and rounds played on a prepaid pass (one unit each)
export const usageSessions = pgTable("usage_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  passId: varchar("pass_id").notNull().references(() => classPasses.id, { onDelete: 'cascade' }),
  sessionDate: timestamp("session_date").notNull(),
  units: doublePrecision("units").notNull(), // decimal units (e.g., 2.5 hours)
  costPerUnit: integer("cost_per_unit").notNull(), // actual rate used for this session in cents, before tax (can be overridden)
  taxRate: doublePrecision("tax_rate").notNull().default(0), // percent; 0 also covers sessions from before tax was recorded
  freeUnits: doublePrecision("free_units").notNull().default(0), // the part of units covered by the pass's weekly free units
  cost: integer("cost").notNull(), // auto-calculated cost in cents (units that aren't free * costPerUnit, plus tax)
  paidFrom: text("paid_from").$type<PaidFrom>().notNull().default("extra"),
  balanceUsed: integer("balance_used").notNull().default(0), // cents taken from a prepaid balance, before tax
  course: text("course"),
  rateName: text("rate_name"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

// A named date range for one or more activities, such as winter golf. It holds no passes or
// payments itself: dates and activity names decide what belongs to it.
export const seasons = pgTable(
  "seasons",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text("name").notNull(),
    startsOn: date("starts_on").notNull(), // calendar days as YYYY-MM-DD, both included
    endsOn: date("ends_on").notNull(),
    activities: text("activities").array().notNull(), // studio names
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("seasons_user_id_idx").on(table.userId),
    check("seasons_dates_in_order", sql`${table.endsOn} >= ${table.startsOn}`),
  ],
);

// Prices arrive before tax with a rate; the server works out what was paid.
export const taxRateSchema = z.number().min(0).max(30);

// Insert schema for class pack type
const classPackFields = z.object({
  totalClasses: z.number().min(1).max(999),
  studioName: z.string().min(1).max(100),
  cost: z.number().min(0),
  notes: z.string().optional(),
  expirationDate: z.date().optional(),
  taxRate: taxRateSchema.default(0),
  trackingType: z.literal('class_pack'),
});

const weeklyFreeUnitsSchema = z.number().min(0).max(168);

// Insert schema for usage-based type
const usageBasedFields = z.object({
  studioName: z.string().min(1).max(100),
  unitType: z.string().min(1).max(50),
  costPerUnit: z.number().min(0),
  membershipFee: z.number().min(0).optional(),
  membershipPeriod: z.enum(['yearly', 'monthly', 'one_time']).optional(),
  weeklyFreeUnits: weeklyFreeUnitsSchema.default(0), // counted from the day it was paid
  cost: z.number().min(0), // same as the membership fee
  notes: z.string().optional(),
  expirationDate: z.date().optional(),
  taxRate: taxRateSchema.default(0),
  trackingType: z.literal('usage_based'),
});

const nameSchema = z.string().trim().min(1).max(100);
const hasDuplicates = (items: { name: string }[]) => new Set(items.map(({ name }) => name)).size < items.length;

export const coursesSchema = z.object({
  freeRounds: z.number().int().min(0).max(99),
  courses: z.array(z.object({
    name: nameSchema,
    rates: z.array(z.object({ name: nameSchema, price: z.number().int().min(0).max(1_000_000) })).max(20)
      .refine((rates) => !hasDuplicates(rates), "Each rate needs its own name"),
  })).max(50).refine((courses) => !hasDuplicates(courses), "Each course needs its own name"),
});

// Insert schema for prepaid type
const prepaidFields = z.object({
  studioName: z.string().min(1).max(100),
  cost: z.number().int().min(1), // money loaded, before tax
  freeRounds: z.number().int().min(0).max(99).default(0),
  notes: z.string().optional(),
  expirationDate: z.date().optional(),
  taxRate: taxRateSchema.default(0),
  trackingType: z.literal('prepaid'),
});

// Union schema that accepts any type
export const insertClassPassSchema = z.discriminatedUnion('trackingType', [
  classPackFields,
  usageBasedFields,
  prepaidFields,
]);

const EARLIEST_DAY = "2000-01-01";

// Allows tomorrow in UTC, because it can already be "today" east of the server.
export const pastDaySchema = z.string().date().refine(
  (day) => day >= EARLIEST_DAY && day <= new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  "Date must be between 2000 and today",
);

const seasonDaySchema = z.string().date().refine(
  (day) => day >= EARLIEST_DAY && day <= "2100-12-31",
  "Date must be between 2000 and 2100",
);

export const weeklyFreeSchema = z.object({
  weeklyFreeUnits: weeklyFreeUnitsSchema,
  weeklyFreeFrom: seasonDaySchema,
});

export const seasonSchema = z.object({
  name: z.string().trim().min(1).max(100),
  startsOn: seasonDaySchema,
  endsOn: seasonDaySchema,
  activities: z.array(z.string().min(1).max(100)).min(1).max(100),
}).refine((season) => season.endsOn >= season.startsOn, "The season must end after it starts");

// Schema for updating class passes - only allow specific fields.
// Cost is left out because it only changes through payments.
export const updateClassPassSchema = z.object({
  studioName: z.string().min(1).max(100).optional(),
  expirationDate: z.date().optional(),
  notes: z.string().optional(),
  remainingClasses: z.number().min(0).max(999).optional(),
  totalClasses: z.number().min(1).max(999).optional(),
  archived: z.boolean().optional(),
});

// Insert schema for usage sessions
export const insertUsageSessionSchema = createInsertSchema(usageSessions).omit({
  id: true,
  passId: true, // will be provided in API route
  cost: true, // auto-calculated from units * costPerUnit
  costPerUnit: true, // optional override, defaults to pass.costPerUnit
  taxRate: true, // optional override, defaults to pass.taxRate
  freeUnits: true, // worked out from the week's other sessions
  paidFrom: true, // these four belong to rounds, see roundSchema
  balanceUsed: true,
  course: true,
  rateName: true,
  createdAt: true,
}).extend({
  sessionDate: z.date(),
  units: z.number().min(0.1).max(999),
  costPerUnit: z.number().int().positive().optional(), // optional override in cents
  taxRate: taxRateSchema.optional(),
  notes: z.string().optional(),
});

// Corrections send every field, so what was on screen is what gets saved. Amounts are in cents.
export const sessionCorrectionSchema = z.object({
  sessionDate: z.coerce.date(),
  units: z.number().min(0.1).max(999),
  costPerUnit: z.number().int().min(0).max(1_000_000),
  taxRate: taxRateSchema.default(0),
  notes: z.string().trim().max(1000),
});

export const roundSchema = z.object({
  sessionDate: z.coerce.date(),
  course: nameSchema,
  rateName: z.string().trim().max(100),
  price: z.number().int().min(0).max(1_000_000), // before tax
  taxRate: taxRateSchema.default(0), // only used when it was paid extra
  paidFrom: z.enum(PAID_FROM),
  notes: z.string().trim().max(1000).default(""),
});

export const paymentCorrectionSchema = z.object({
  amount: z.number().int().min(1).max(10_000_000), // before tax
  taxRate: taxRateSchema.default(0),
  paidOn: pastDaySchema,
});

// Adds tax to entries saved without a rate. Anything that already has one is left alone.
export const addTaxSchema = z.object({
  taxRate: taxRateSchema.refine((rate) => rate > 0, "Tax must be above zero"),
  paymentIds: z.array(z.string()).max(1000),
  sessionIds: z.array(z.string()).max(1000),
  passIds: z.array(z.string()).max(1000), // pay-per-use passes whose rate for new sessions is before tax
});

export type User = typeof users.$inferSelect;
export type UpsertUser = typeof users.$inferInsert;
export type ClassPass = typeof classPasses.$inferSelect;
export type InsertClassPass = z.infer<typeof insertClassPassSchema>;
export type UpdateClassPass = z.infer<typeof updateClassPassSchema>;
export type Payment = typeof payments.$inferSelect;
export type PaymentCorrection = z.infer<typeof paymentCorrectionSchema>;
export type AddTax = z.infer<typeof addTaxSchema>;
export type WeeklyFree = z.infer<typeof weeklyFreeSchema>;
export type Round = z.infer<typeof roundSchema>;
export type SessionCorrection = z.infer<typeof sessionCorrectionSchema>;
export type CheckIn = typeof checkIns.$inferSelect;
export type Season = typeof seasons.$inferSelect;
export type SeasonInput = z.infer<typeof seasonSchema>;
export type UsageSession = typeof usageSessions.$inferSelect;
export type Spending = { payments: Payment[]; sessions: UsageSession[] };
export type InsertUsageSession = z.infer<typeof insertUsageSessionSchema>;
