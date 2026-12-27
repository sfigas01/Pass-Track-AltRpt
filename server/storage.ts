import { type User, type UpsertUser, type ClassPass, type InsertClassPass, type CheckIn, type UsageSession, type InsertUsageSession, type Payment, type PaymentCorrection, type SessionCorrection, type Season, type SeasonInput, type Spending, users, classPasses, payments, checkIns, seasons, usageSessions } from "@shared/schema";
import { db } from "./db";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { eq, and, gt, inArray, desc, getTableColumns, sum, count, sql } from "drizzle-orm";

export interface IStorage {
  // User operations - used by auth
  getUser(id: string): Promise<User | undefined>;
  upsertUserByEmail(user: UpsertUser & { email: string }): Promise<User>;
  
  // Class pass operations - now filtered by userId for security
  getClassPass(id: string, userId: string): Promise<ClassPass | undefined>;
  getAllClassPasses(userId: string): Promise<ClassPass[]>;
  createClassPass(pass: InsertClassPass & { paidOn: string; userId: string }): Promise<ClassPass>;
  extendClassPass(id: string, userId: string, extension: { classes: number; amount: number; paidOn: string }): Promise<ClassPass | undefined>;
  renewMembership(id: string, userId: string, renewal: { amount: number; paidOn: string }): Promise<ClassPass | undefined>;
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
      cost: insertPass.cost,
      notes: insertPass.notes || null,
    };

    let values;
    if (insertPass.trackingType === 'class_pack') {
      values = {
        ...baseValues,
        totalClasses: insertPass.totalClasses,
        remainingClasses: insertPass.totalClasses,
      };
    } else {
      // usage_based
      values = {
        ...baseValues,
        unitType: insertPass.unitType,
        costPerUnit: insertPass.costPerUnit,
        membershipFee: insertPass.membershipFee || null,
        membershipPeriod: insertPass.membershipPeriod || null,
      };
    }

    return db.transaction(async (tx) => {
      const [pass] = await tx.insert(classPasses).values(values).returning();
      if (pass.cost > 0) {
        await tx.insert(payments).values({ passId: pass.id, kind: 'purchase', amount: pass.cost, paidOn: insertPass.paidOn });
      }
      return pass;
    });
  }

  async extendClassPass(id: string, userId: string, extension: { classes: number; amount: number; paidOn: string }): Promise<ClassPass | undefined> {
    return this.recordPayment(id, userId, { kind: 'extension', amount: extension.amount, paidOn: extension.paidOn }, {
      totalClasses: sql`coalesce(${classPasses.totalClasses}, 0) + ${extension.classes}`,
      remainingClasses: sql`coalesce(${classPasses.remainingClasses}, 0) + ${extension.classes}`,
    });
  }

  async renewMembership(id: string, userId: string, renewal: { amount: number; paidOn: string }): Promise<ClassPass | undefined> {
    return this.recordPayment(id, userId, { kind: 'renewal', ...renewal }, { membershipFee: renewal.amount });
  }

  // Changes the pass and stores the payment together, so the pass's cost always matches its payments.
  private async recordPayment(
    passId: string,
    userId: string,
    payment: Pick<Payment, 'kind' | 'amount' | 'paidOn'>,
    passChanges: PgUpdateSetSource<typeof classPasses>,
  ): Promise<ClassPass | undefined> {
    return db.transaction(async (tx) => {
      const [pass] = await tx
        .update(classPasses)
        .set({ ...passChanges, cost: sql`${classPasses.cost} + ${payment.amount}` })
        .where(and(eq(classPasses.id, passId), eq(classPasses.userId, userId)))
        .returning();
      if (pass && payment.amount > 0) {
        await tx.insert(payments).values({ passId, ...payment });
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
    return db.transaction(async (tx) => {
      const [pass] = await tx.select(getTableColumns(classPasses)).from(classPasses)
        .innerJoin(payments, eq(payments.passId, classPasses.id))
        .where(and(eq(payments.id, id), eq(classPasses.userId, userId)))
        .for('update');
      if (!pass) return undefined;

      const [payment] = await tx.update(payments).set(correction).where(eq(payments.id, id)).returning();
      const passPayments = await tx.select().from(payments)
        .where(eq(payments.passId, pass.id)).orderBy(desc(payments.createdAt));
      const isCurrentFee = pass.trackingType === 'usage_based' && passPayments[0].id === id;
      await tx.update(classPasses).set({
        cost: passPayments.reduce((total, { amount }) => total + amount, 0),
        purchaseDate: payment.kind === 'purchase' ? middayOn(payment.paidOn) : pass.purchaseDate,
        membershipFee: isCurrentFee ? payment.amount : pass.membershipFee,
      }).where(eq(classPasses.id, pass.id));
      return payment;
    });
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
    // Verify the pass belongs to the user and is usage-based
    const pass = await this.getClassPass(passId, userId);
    if (!pass || pass.trackingType !== 'usage_based') {
      throw new Error('Invalid pass or not a usage-based tracking pass');
    }

    // Use override costPerUnit if provided, otherwise use the pass's default rate
    const costPerUnit = session.costPerUnit ?? pass.costPerUnit ?? 0;
    
    // Calculate cost: units * costPerUnit
    const cost = Math.round(session.units * costPerUnit);

    const [usageSession] = await db
      .insert(usageSessions)
      .values({
        passId,
        sessionDate: session.sessionDate,
        units: session.units,
        costPerUnit,
        cost,
        notes: session.notes || null,
      })
      .returning();

    return usageSession;
  }

  async correctUsageSession(id: string, userId: string, correction: SessionCorrection): Promise<UsageSession | undefined> {
    const [session] = await db.update(usageSessions)
      .set({ ...correction, notes: correction.notes || null, cost: Math.round(correction.units * correction.costPerUnit) })
      .where(this.ownSession(id, userId)).returning();
    return session;
  }

  async deleteUsageSession(id: string, userId: string): Promise<boolean> {
    const deleted = await db.delete(usageSessions)
      .where(this.ownSession(id, userId)).returning({ id: usageSessions.id });
    return deleted.length > 0;
  }

  private ownSession(id: string, userId: string) {
    const ownPasses = db.select({ id: classPasses.id }).from(classPasses).where(eq(classPasses.userId, userId));
    return and(eq(usageSessions.id, id), inArray(usageSessions.passId, ownPasses));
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