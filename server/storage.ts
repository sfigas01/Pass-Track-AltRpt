import { type AddTax, type User, type UpsertUser, type ClassPass, type InsertClassPass, type CheckIn, type UsageSession, type InsertUsageSession, type Payment, type PaymentCorrection, type Round, type SessionCorrection, type Season, type SeasonInput, type Spending, type WeeklyFree, users, classPasses, payments, checkIns, seasons, usageSessions } from "@shared/schema";
import { prepaidBalance } from "@shared/balance";
import { shareFreeUnits } from "@shared/free-units";
import { sessionCost, withTax } from "@shared/tax";
import { db } from "./db";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { eq, and, gt, inArray, desc, getTableColumns, sum, count, sql } from "drizzle-orm";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// The round can't be paid for the way it was entered. The message is shown to the user.
export class RoundRefused extends Error {}

type NewPayment = Pick<Payment, "amount" | "taxRate" | "paidOn">; // amount is before tax

export interface IStorage {
  // User operations - used by auth
  getUser(id: string): Promise<User | undefined>;
  upsertUserByEmail(user: UpsertUser & { email: string }): Promise<User>;
  
  // Class pass operations - now filtered by userId for security
  getClassPass(id: string, userId: string): Promise<ClassPass | undefined>;
  getAllClassPasses(userId: string): Promise<ClassPass[]>;
  createClassPass(pass: InsertClassPass & { paidOn: string; userId: string }): Promise<ClassPass>;
  extendClassPass(id: string, userId: string, extension: { classes: number } & NewPayment): Promise<ClassPass | undefined>;
  renewMembership(id: string, userId: string, renewal: NewPayment): Promise<ClassPass | undefined>;
  addTax(userId: string, selection: AddTax): Promise<void>;
  addToBalance(id: string, userId: string, payment: NewPayment): Promise<ClassPass | undefined>;
  setWeeklyFree(id: string, userId: string, plan: WeeklyFree): Promise<ClassPass | undefined>;
  logRound(passId: string, userId: string, round: Round): Promise<UsageSession | undefined>;
  correctRound(id: string, userId: string, round: Round): Promise<UsageSession | undefined>;
  getPayments(passId: string, userId: string): Promise<Payment[]>;
  correctPayment(id: string, userId: string, correction: PaymentCorrection): Promise<Payment | undefined>;
  getSpending(userId: string): Promise<Spending>;
  checkIn(id: string, userId: string, visitedOn: string): Promise<ClassPass | undefined>;
  getCheckIns(passId: string, userId: string): Promise<CheckIn[]>;
  updateClassPass(id: string, userId: string, updates: Partial<ClassPass>): Promise<ClassPass | undefined>;
  deleteClassPass(id: string, userId: string): Promise<boolean>;
  archiveClassPass(id: string, userId: string): Promise<ClassPass | undefined>;
  unarchiveClassPass(id: string, userId: string): Promise<ClassPass | undefined>;
  
  // Seasons - named date ranges for looking at spending
  getSeasons(userId: string): Promise<Season[]>;
  createSeason(userId: string, season: SeasonInput): Promise<Season>;
  updateSeason(id: string, userId: string, season: SeasonInput): Promise<Season | undefined>;
  deleteSeason(id: string, userId: string): Promise<boolean>;

  // Usage session operations - for usage-based tracking
  getUsageSessions(passId: string, userId: string): Promise<UsageSession[]>;
  createUsageSession(passId: string, userId: string, session: InsertUsageSession): Promise<UsageSession>;
  correctUsageSession(id: string, userId: string, correction: SessionCorrection): Promise<UsageSession | undefined>;
  deleteUsageSession(id: string, userId: string): Promise<boolean>;
  getUsageAnalytics(passId: string, userId: string): Promise<{ totalUnits: number; totalCost: number; sessionCount: number }>;
}

// Midday in UTC is the same calendar day in Toronto.
const middayOn = (day: string) => new Date(`${day}T12:00:00Z`);

export class DatabaseStorage implements IStorage {
  // User operations - used by auth
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  // Email is the stable identity across login providers: an existing row keeps
  // its id (and therefore its passes); only profile fields are refreshed.
  async upsertUserByEmail(userData: UpsertUser & { email: string }): Promise<User> {
    const { id: _id, ...profile } = userData;
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({
        target: users.email,
        set: {
          ...profile,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  // Class pass operations - now filtered by userId for security
  async getClassPass(id: string, userId: string): Promise<ClassPass | undefined> {
    const [pass] = await db.select().from(classPasses)
      .where(and(eq(classPasses.id, id), eq(classPasses.userId, userId)));
    return pass || undefined;
  }

  async getAllClassPasses(userId: string): Promise<ClassPass[]> {
    return await db.select().from(classPasses)
      .where(eq(classPasses.userId, userId))
      .orderBy(classPasses.purchaseDate);
  }

  async createClassPass(insertPass: InsertClassPass & { paidOn: string; userId: string }): Promise<ClassPass> {
    // Handle both class pack and usage-based tracking types
    const baseValues = {
      userId: insertPass.userId,
      studioName: insertPass.studioName,
      trackingType: insertPass.trackingType,
      purchaseDate: middayOn(insertPass.paidOn),
      expirationDate: insertPass.expirationDate,
      taxRate: insertPass.taxRate,
      cost: withTax(insertPass.cost, insertPass.taxRate),
      notes: insertPass.notes || null,
    };

    let values;
    if (insertPass.trackingType === 'class_pack') {
      values = {
        ...baseValues,
        totalClasses: insertPass.totalClasses,
        remainingClasses: insertPass.totalClasses,
      };
    } else if (insertPass.trackingType === 'prepaid') {
      values = { ...baseValues, freeRounds: insertPass.freeRounds };
    } else {
      // usage_based
      values = {
        ...baseValues,
        unitType: insertPass.unitType,
        costPerUnit: insertPass.costPerUnit,
        membershipFee: insertPass.membershipFee ? withTax(insertPass.membershipFee, insertPass.taxRate) : null,
        membershipPeriod: insertPass.membershipPeriod || null,
        weeklyFreeUnits: insertPass.weeklyFreeUnits,
        weeklyFreeFrom: insertPass.weeklyFreeUnits ? insertPass.paidOn : null,
      };
    }

    return db.transaction(async (tx) => {
      const [pass] = await tx.insert(classPasses).values(values).returning();
      if (pass.cost > 0) {
        await tx.insert(payments).values({ passId: pass.id, kind: 'purchase', amount: pass.cost, taxRate: pass.taxRate, paidOn: insertPass.paidOn });
      }
      return pass;
    });
  }

  async extendClassPass(id: string, userId: string, extension: { classes: number } & NewPayment): Promise<ClassPass | undefined> {
    return this.recordPayment(id, userId, { kind: 'extension', amount: extension.amount, taxRate: extension.taxRate, paidOn: extension.paidOn }, {
      totalClasses: sql`coalesce(${classPasses.totalClasses}, 0) + ${extension.classes}`,
      remainingClasses: sql`coalesce(${classPasses.remainingClasses}, 0) + ${extension.classes}`,
    });
  }

  async renewMembership(id: string, userId: string, renewal: NewPayment): Promise<ClassPass | undefined> {
    return this.recordPayment(id, userId, { kind: 'renewal', ...renewal }, {
      membershipFee: withTax(renewal.amount, renewal.taxRate),
      taxRate: renewal.taxRate,
    });
  }

  async addToBalance(id: string, userId: string, payment: NewPayment): Promise<ClassPass | undefined> {
    return this.recordPayment(id, userId, { kind: 'top_up', ...payment }, {});
  }

  async setWeeklyFree(id: string, userId: string, plan: WeeklyFree): Promise<ClassPass | undefined> {
    return db.transaction(async (tx) => {
      const [pass] = await tx.update(classPasses).set(plan)
        .where(and(eq(classPasses.id, id), eq(classPasses.userId, userId), eq(classPasses.trackingType, 'usage_based')))
        .returning();
      if (pass) await this.settleFreeUnits(tx, pass);
      return pass;
    });
  }

  async logRound(passId: string, userId: string, round: Round): Promise<UsageSession | undefined> {
    return db.transaction(async (tx) => {
      const [pass] = await tx.select().from(classPasses)
        .where(and(eq(classPasses.id, passId), eq(classPasses.userId, userId), eq(classPasses.trackingType, 'prepaid')))
        .for('update');
      if (!pass) return undefined;
      const [session] = await tx.insert(usageSessions)
        .values({ passId, ...(await this.settleRound(tx, pass, round)) }).returning();
      return session;
    });
  }

  async correctRound(id: string, userId: string, round: Round): Promise<UsageSession | undefined> {
    return db.transaction(async (tx) => {
      const pass = await this.lockPassOf(tx, id, userId);
      if (pass?.trackingType !== 'prepaid') return undefined;
      const [session] = await tx.update(usageSessions)
        .set(await this.settleRound(tx, pass, round, id)).where(eq(usageSessions.id, id)).returning();
      return session;
    });
  }

  // Works out where a round's money comes from. The caller holds a lock on the pass, so two rounds can't use the same balance.
  private async settleRound(tx: Transaction, pass: ClassPass, { price, notes, ...round }: Round, replacesId?: string) {
    const [paid, rounds] = await Promise.all([
      tx.select().from(payments).where(eq(payments.passId, pass.id)),
      tx.select().from(usageSessions).where(eq(usageSessions.passId, pass.id)),
    ]);
    const { left, freeLeft } = prepaidBalance(paid, rounds.filter(({ id }) => id !== replacesId), pass.freeRounds);
    if (round.paidFrom === 'balance' && price > left) {
      throw new RoundRefused("There isn't enough left in the balance. Add money first, or mark it as paid extra.");
    }
    if (round.paidFrom === 'free' && freeLeft < 1) {
      throw new RoundRefused("There are no free rounds left.");
    }
    return {
      ...round,
      units: 1,
      costPerUnit: price,
      balanceUsed: round.paidFrom === 'balance' ? price : 0,
      cost: round.paidFrom === 'extra' ? withTax(price, round.taxRate) : 0,
      notes: notes || null,
    };
  }

  // Changes the pass and stores the payment together, so the pass's cost always matches its payments.
  private async recordPayment(
    passId: string,
    userId: string,
    { amount, ...payment }: NewPayment & Pick<Payment, 'kind'>,
    passChanges: PgUpdateSetSource<typeof classPasses>,
  ): Promise<ClassPass | undefined> {
    const paid = withTax(amount, payment.taxRate);
    return db.transaction(async (tx) => {
      const [pass] = await tx
        .update(classPasses)
        .set({ ...passChanges, cost: sql`${classPasses.cost} + ${paid}` })
        .where(and(eq(classPasses.id, passId), eq(classPasses.userId, userId)))
        .returning();
      if (pass && paid > 0) {
        await tx.insert(payments).values({ passId, ...payment, amount: paid });
      }
      return pass;
    });
  }

  async getPayments(passId: string, userId: string): Promise<Payment[]> {
    const pass = await this.getClassPass(passId, userId);
    if (!pass) {
      return [];
    }

    return await db
      .select()
      .from(payments)
      .where(eq(payments.passId, passId))
      .orderBy(payments.paidOn, payments.createdAt);
  }

  // Keeps the pass in step: its cost, the day it was bought and its current membership fee.
  async correctPayment(id: string, userId: string, correction: PaymentCorrection): Promise<Payment | undefined> {
    return db.transaction((tx) => this.applyPaymentCorrection(tx, id, userId, correction));
  }

  // All or nothing, and safe to send twice: only entries with no tax rate are changed.
  async addTax(userId: string, { taxRate, paymentIds, sessionIds, passIds }: AddTax): Promise<void> {
    await db.transaction(async (tx) => {
      const ownPasses = and(eq(classPasses.userId, userId), eq(classPasses.trackingType, 'usage_based'));
      const sessions = await tx.select(getTableColumns(usageSessions)).from(usageSessions)
        .innerJoin(classPasses, eq(usageSessions.passId, classPasses.id))
        .where(and(ownPasses, inArray(usageSessions.id, sessionIds), eq(usageSessions.taxRate, 0)))
        .for('update');
      for (const session of sessions) {
        await tx.update(usageSessions).set({ taxRate, cost: withTax(session.cost, taxRate) }).where(eq(usageSessions.id, session.id));
      }

      const untaxed = await tx.select(getTableColumns(payments)).from(payments)
        .innerJoin(classPasses, eq(payments.passId, classPasses.id))
        .where(and(eq(classPasses.userId, userId), inArray(payments.id, paymentIds), eq(payments.taxRate, 0)))
        .for('update');
      for (const { id, amount, paidOn } of untaxed) {
        await this.applyPaymentCorrection(tx, id, userId, { amount, paidOn, taxRate });
      }

      await tx.update(classPasses).set({ taxRate })
        .where(and(ownPasses, inArray(classPasses.id, passIds), eq(classPasses.taxRate, 0)));
    });
  }

  private async applyPaymentCorrection(tx: Transaction, id: string, userId: string, correction: PaymentCorrection): Promise<Payment | undefined> {
    const [pass] = await tx.select(getTableColumns(classPasses)).from(classPasses)
      .innerJoin(payments, eq(payments.passId, classPasses.id))
      .where(and(eq(payments.id, id), eq(classPasses.userId, userId)))
      .for('update');
    if (!pass) return undefined;

    const [payment] = await tx.update(payments)
      .set({ ...correction, amount: withTax(correction.amount, correction.taxRate) })
      .where(eq(payments.id, id)).returning();
    const passPayments = await tx.select().from(payments)
      .where(eq(payments.passId, pass.id)).orderBy(desc(payments.createdAt));
    const isCurrentFee = pass.trackingType === 'usage_based' && passPayments[0].id === id;
    await tx.update(classPasses).set({
      cost: passPayments.reduce((total, { amount }) => total + amount, 0),
      purchaseDate: payment.kind === 'purchase' ? middayOn(payment.paidOn) : pass.purchaseDate,
      membershipFee: isCurrentFee ? payment.amount : pass.membershipFee,
      taxRate: isCurrentFee ? payment.taxRate : pass.taxRate,
    }).where(eq(classPasses.id, pass.id));
    return payment;
  }

  async updateClassPass(id: string, userId: string, updates: Partial<ClassPass>): Promise<ClassPass | undefined> {
    const [updatedPass] = await db
      .update(classPasses)
      .set(updates)
      .where(and(eq(classPasses.id, id), eq(classPasses.userId, userId)))
      .returning();
    return updatedPass || undefined;
  }

  // Everything paid across all of a user's passes, archived ones included
  async getSpending(userId: string): Promise<Spending> {
    const [paid, sessions] = await Promise.all([
      db.select(getTableColumns(payments)).from(payments)
        .innerJoin(classPasses, eq(payments.passId, classPasses.id))
        .where(eq(classPasses.userId, userId)),
      db.select(getTableColumns(usageSessions)).from(usageSessions)
        .innerJoin(classPasses, eq(usageSessions.passId, classPasses.id))
        .where(eq(classPasses.userId, userId)),
    ]);
    return { payments: paid, sessions };
  }

  async getSeasons(userId: string): Promise<Season[]> {
    return db.select().from(seasons).where(eq(seasons.userId, userId)).orderBy(desc(seasons.startsOn), seasons.name);
  }

  async createSeason(userId: string, season: SeasonInput): Promise<Season> {
    const [created] = await db.insert(seasons).values({ ...season, userId }).returning();
    return created;
  }

  async updateSeason(id: string, userId: string, season: SeasonInput): Promise<Season | undefined> {
    const [updated] = await db.update(seasons).set(season)
      .where(and(eq(seasons.id, id), eq(seasons.userId, userId))).returning();
    return updated;
  }

  async deleteSeason(id: string, userId: string): Promise<boolean> {
    const deleted = await db.delete(seasons)
      .where(and(eq(seasons.id, id), eq(seasons.userId, userId))).returning({ id: seasons.id });
    return deleted.length > 0;
  }

  // Uses one class and stores the visit together. Returns undefined when no class is left to use.
  async checkIn(id: string, userId: string, visitedOn: string): Promise<ClassPass | undefined> {
    return db.transaction(async (tx) => {
      const [pass] = await tx
        .update(classPasses)
        .set({ remainingClasses: sql`${classPasses.remainingClasses} - 1` })
        .where(and(eq(classPasses.id, id), eq(classPasses.userId, userId), gt(classPasses.remainingClasses, 0)))
        .returning();
      if (pass) {
        await tx.insert(checkIns).values({ passId: id, visitedOn });
      }
      return pass;
    });
  }

  // Newest first
  async getCheckIns(passId: string, userId: string): Promise<CheckIn[]> {
    const pass = await this.getClassPass(passId, userId);
    if (!pass) {
      return [];
    }

    return await db
      .select()
      .from(checkIns)
      .where(eq(checkIns.passId, passId))
      .orderBy(desc(checkIns.visitedOn), desc(checkIns.createdAt));
  }

  async deleteClassPass(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(classPasses)
      .where(and(eq(classPasses.id, id), eq(classPasses.userId, userId)));
    return (result.rowCount || 0) > 0;
  }

  async archiveClassPass(id: string, userId: string): Promise<ClassPass | undefined> {
    return this.updateClassPass(id, userId, { archived: true });
  }

  async unarchiveClassPass(id: string, userId: string): Promise<ClassPass | undefined> {
    return this.updateClassPass(id, userId, { archived: false });
  }

  // Usage session operations - for usage-based tracking
  async getUsageSessions(passId: string, userId: string): Promise<UsageSession[]> {
    // Verify the pass belongs to the user
    const pass = await this.getClassPass(passId, userId);
    if (!pass) {
      return [];
    }

    return await db
      .select()
      .from(usageSessions)
      .where(eq(usageSessions.passId, passId))
      .orderBy(usageSessions.sessionDate);
  }

  async createUsageSession(passId: string, userId: string, session: InsertUsageSession): Promise<UsageSession> {
    return db.transaction(async (tx) => {
      // Verify the pass belongs to the user and is usage-based
      const [pass] = await tx.select().from(classPasses)
        .where(and(eq(classPasses.id, passId), eq(classPasses.userId, userId), eq(classPasses.trackingType, 'usage_based')))
        .for('update');
      if (!pass) {
        throw new Error('Invalid pass or not a usage-based tracking pass');
      }

      const price = {
        units: session.units,
        costPerUnit: session.costPerUnit ?? pass.costPerUnit ?? 0, // the pass's rate unless overridden
        taxRate: session.taxRate ?? pass.taxRate,
      };
      const [created] = await tx.insert(usageSessions)
        .values({ passId, sessionDate: session.sessionDate, ...price, cost: sessionCost(price), notes: session.notes || null })
        .returning();
      return (await this.settleFreeUnits(tx, pass)).get(created.id) ?? created;
    });
  }

  async correctUsageSession(id: string, userId: string, correction: SessionCorrection): Promise<UsageSession | undefined> {
    return db.transaction(async (tx) => {
      const pass = await this.lockPassOf(tx, id, userId);
      if (pass?.trackingType !== 'usage_based') return undefined;
      const [session] = await tx.update(usageSessions)
        .set({ ...correction, notes: correction.notes || null, freeUnits: 0, cost: sessionCost(correction) })
        .where(eq(usageSessions.id, id)).returning();
      return (await this.settleFreeUnits(tx, pass)).get(id) ?? session;
    });
  }

  async deleteUsageSession(id: string, userId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const pass = await this.lockPassOf(tx, id, userId);
      if (!pass) return false;
      await tx.delete(usageSessions).where(eq(usageSessions.id, id));
      if (pass.trackingType === 'usage_based') await this.settleFreeUnits(tx, pass);
      return true;
    });
  }

  private async lockPassOf(tx: Transaction, sessionId: string, userId: string): Promise<ClassPass | undefined> {
    const [pass] = await tx.select(getTableColumns(classPasses)).from(classPasses)
      .innerJoin(usageSessions, eq(usageSessions.passId, classPasses.id))
      .where(and(eq(usageSessions.id, sessionId), eq(classPasses.userId, userId)))
      .for('update');
    return pass;
  }

  // Shares out each week's free units again and returns the sessions that changed. Others keep the cost they were saved with.
  // The caller holds a lock on the pass, so two sessions can't use the same free units.
  private async settleFreeUnits(tx: Transaction, pass: ClassPass): Promise<Map<string, UsageSession>> {
    const sessions = await tx.select().from(usageSessions).where(eq(usageSessions.passId, pass.id));
    const free = shareFreeUnits(pass, sessions);
    const changed = new Map<string, UsageSession>();
    for (const session of sessions) {
      const freeUnits = free.get(session.id) ?? 0;
      if (freeUnits === session.freeUnits) continue;
      const [updated] = await tx.update(usageSessions)
        .set({ freeUnits, cost: sessionCost({ ...session, freeUnits }) })
        .where(eq(usageSessions.id, session.id)).returning();
      changed.set(updated.id, updated);
    }
    return changed;
  }

  async getUsageAnalytics(passId: string, userId: string): Promise<{ totalUnits: number; totalCost: number; sessionCount: number }> {
    // Verify the pass belongs to the user
    const pass = await this.getClassPass(passId, userId);
    if (!pass) {
      return { totalUnits: 0, totalCost: 0, sessionCount: 0 };
    }

    const result = await db
      .select({
        totalUnits: sum(usageSessions.units),
        totalCost: sum(usageSessions.cost),
        sessionCount: count(),
      })
      .from(usageSessions)
      .where(eq(usageSessions.passId, passId));

    const data = result[0];
    return {
      totalUnits: Number(data.totalUnits) || 0,
      totalCost: Number(data.totalCost) || 0,
      sessionCount: Number(data.sessionCount) || 0,
    };
  }
}

export const storage = new DatabaseStorage();