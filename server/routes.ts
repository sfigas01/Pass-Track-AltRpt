import type { Express } from "express";
import { createServer, type Server } from "http";
import { RoundRefused, storage } from "./storage";
import { isDatabaseUpToDate } from "./health";
import { addTaxSchema, insertClassPassSchema, updateClassPassSchema, insertUsageSessionSchema, pastDaySchema, coursesSchema, paymentCorrectionSchema, roundSchema, seasonSchema, sessionCorrectionSchema, taxRateSchema, weeklyFreeSchema } from "@shared/schema";
import { canRenew, overlappingSeason } from "@shared/spending";
import { setupAuth, isAuthenticated } from "./auth";
import { z } from "zod";

// The app always sends the date; this only covers requests that leave it out.
const dayOrToday = pastDaySchema.default(() => new Date().toISOString().slice(0, 10));

export async function registerRoutes(app: Express): Promise<Server> {
  // Health check for the hosting platform - registered before auth so it needs no session.
  // Railway keeps the previous version running when a new one fails this.
  app.get("/health", async (_req, res) => {
    try {
      if (await isDatabaseUpToDate()) {
        res.json({ status: "ok" });
      } else {
        res.status(503).json({ status: "database needs a migration" });
      }
    } catch {
      res.status(503).json({ status: "database unavailable" });
    }
  });

  // Setup authentication - must be first
  await setupAuth(app);

  // Auth route - get current user
  app.get('/api/auth/user', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);
      res.json(user);
    } catch (error) {
      console.error("Error fetching user");
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Class Passes API Routes - All protected with authentication
  
  // GET /api/class-passes - Get all class passes for authenticated user
  app.get("/api/class-passes", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const passes = await storage.getAllClassPasses(userId);
      res.json(passes);
    } catch (error) {
      console.error("Error fetching class passes");
      res.status(500).json({ message: "Failed to fetch class passes" });
    }
  });

  // GET /api/class-passes/spending - Every payment and session across the user's passes.
  // Registered before /:id, which would otherwise match it.
  app.get("/api/class-passes/spending", isAuthenticated, async (req: any, res) => {
    try {
      res.json(await storage.getSpending(req.user.claims.sub));
    } catch (error) {
      console.error("Error fetching spending");
      res.status(500).json({ message: "Failed to fetch spending" });
    }
  });

  // GET /api/class-passes/:id - Get a specific class pass (user's own only)
  app.get("/api/class-passes/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const pass = await storage.getClassPass(req.params.id, userId);
      if (!pass) {
        return res.status(404).json({ message: "Class pass not found" });
      }
      res.json(pass);
    } catch (error) {
      console.error("Error fetching class pass");
      res.status(500).json({ message: "Failed to fetch class pass" });
    }
  });

  // POST /api/class-passes - Create a new class pass
  app.post("/api/class-passes", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      // Validate input with schema
      const passData = insertClassPassSchema.parse({
        ...req.body,
        expirationDate: req.body.expirationDate ? new Date(req.body.expirationDate) : undefined
      });

      const newPass = await storage.createClassPass({
        ...passData,
        userId,
        paidOn: dayOrToday.parse(req.body.paidOn),
      });
      
      res.status(201).json(newPass);
    } catch (error) {
      console.error("Error creating class pass");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to create class pass" });
    }
  });

  // PUT /api/class-passes/:id - Update a class pass (with proper validation)
  app.put("/api/class-passes/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      // Validate updates with schema to prevent unauthorized field updates
      const updates = updateClassPassSchema.parse({
        ...req.body,
        expirationDate: req.body.expirationDate ? new Date(req.body.expirationDate) : undefined,
      });

      const updatedPass = await storage.updateClassPass(req.params.id, userId, updates);
      if (!updatedPass) {
        return res.status(404).json({ message: "Class pass not found" });
      }
      res.json(updatedPass);
    } catch (error) {
      console.error("Error updating class pass");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to update class pass" });
    }
  });

  // DELETE /api/class-passes/:id - Delete a class pass (user's own only)
  app.delete("/api/class-passes/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const deleted = await storage.deleteClassPass(req.params.id, userId);
      if (!deleted) {
        return res.status(404).json({ message: "Class pass not found" });
      }
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting class pass");
      res.status(500).json({ message: "Failed to delete class pass" });
    }
  });

  // POST /api/class-passes/:id/check-in - Check in to a class
  app.post("/api/class-passes/:id/check-in", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const visitedOn = dayOrToday.parse(req.body?.visitedOn);

      const pass = await storage.getClassPass(req.params.id, userId);
      if (!pass) {
        return res.status(404).json({ message: "Class pass not found" });
      }

      if (pass.trackingType !== 'class_pack') {
        return res.status(400).json({ message: "This endpoint is only for class packs" });
      }

      const updatedPass = await storage.checkIn(req.params.id, userId, visitedOn);
      if (!updatedPass) {
        return res.status(400).json({ message: "No remaining classes" });
      }

      res.json(updatedPass);
    } catch (error) {
      console.error("Error checking in");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to check in" });
    }
  });

  // GET /api/class-passes/:id/check-ins - Dated visits for a class pack, newest first
  app.get("/api/class-passes/:id/check-ins", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      res.json(await storage.getCheckIns(req.params.id, userId));
    } catch (error) {
      console.error("Error fetching check-ins");
      res.status(500).json({ message: "Failed to fetch check-ins" });
    }
  });

  // POST /api/class-passes/:id/extend - Extend a class pass with additional classes
  app.post("/api/class-passes/:id/extend", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const extendSchema = z.object({
        additionalClasses: z.number().min(1).max(50),
        additionalCost: z.number().min(0), // before tax
        taxRate: taxRateSchema.default(0),
        paidOn: dayOrToday,
      });

      const { additionalClasses, additionalCost, taxRate, paidOn } = extendSchema.parse(req.body);

      const pass = await storage.getClassPass(req.params.id, userId);
      if (!pass) {
        return res.status(404).json({ message: "Class pass not found" });
      }

      if (pass.trackingType !== 'class_pack') {
        return res.status(400).json({ message: "This endpoint is only for class packs" });
      }

      const updatedPass = await storage.extendClassPass(req.params.id, userId, {
        classes: additionalClasses,
        amount: Math.round(additionalCost * 100), // Convert dollars to cents
        taxRate,
        paidOn,
      });

      res.json(updatedPass);
    } catch (error) {
      console.error("Error extending class pass");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to extend class pass" });
    }
  });

  // POST /api/class-passes/:id/renew - Record a membership renewal, or money added to a prepaid balance
  app.post("/api/class-passes/:id/renew", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const renewal = z.object({
        amount: z.number().int().positive(), // in cents, before tax
        taxRate: taxRateSchema.default(0),
        paidOn: dayOrToday,
      }).parse(req.body);

      const pass = await storage.getClassPass(req.params.id, userId);
      if (!pass) {
        return res.status(404).json({ message: "Class pass not found" });
      }

      if (!canRenew(pass)) {
        return res.status(400).json({ message: "This pass has no membership to renew" });
      }

      res.json(pass.trackingType === 'prepaid'
        ? await storage.addToBalance(req.params.id, userId, renewal)
        : await storage.renewMembership(req.params.id, userId, renewal));
    } catch (error) {
      console.error("Error renewing membership");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to renew membership" });
    }
  });

  // PUT /api/class-passes/:id/courses - Replace a prepaid pass's courses, rates and number of free rounds
  app.put("/api/class-passes/:id/courses", isAuthenticated, async (req: any, res) => {
    try {
      const pass = await storage.updateClassPass(req.params.id, req.user.claims.sub, coursesSchema.parse(req.body));
      if (!pass) {
        return res.status(404).json({ message: "Class pass not found" });
      }
      res.json(pass);
    } catch (error) {
      console.error("Error saving courses");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to save courses" });
    }
  });

  // PUT /api/class-passes/:id/weekly-free - Set the free hours each week; sessions are worked out again
  app.put("/api/class-passes/:id/weekly-free", isAuthenticated, async (req: any, res) => {
    try {
      const pass = await storage.setWeeklyFree(req.params.id, req.user.claims.sub, weeklyFreeSchema.parse(req.body));
      if (!pass) {
        return res.status(404).json({ message: "Pay-per-use pass not found" });
      }
      res.json(pass);
    } catch (error) {
      console.error("Error saving weekly free hours");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to save weekly free hours" });
    }
  });

  // POST /api/class-passes/:id/rounds - Log a round on a prepaid pass
  app.post("/api/class-passes/:id/rounds", isAuthenticated, async (req: any, res) => {
    try {
      const round = await storage.logRound(req.params.id, req.user.claims.sub, roundSchema.parse(req.body));
      if (!round) {
        return res.status(404).json({ message: "Prepaid pass not found" });
      }
      res.status(201).json(round);
    } catch (error) {
      console.error("Error logging round");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      if (error instanceof RoundRefused) {
        return res.status(409).json({ message: error.message });
      }
      res.status(500).json({ message: "Failed to log round" });
    }
  });

  // PUT /api/rounds/:id - Correct a round; the balance follows. Deleting uses /api/usage-sessions/:id.
  app.put("/api/rounds/:id", isAuthenticated, async (req: any, res) => {
    try {
      const round = await storage.correctRound(req.params.id, req.user.claims.sub, roundSchema.parse(req.body));
      if (!round) {
        return res.status(404).json({ message: "Round not found" });
      }
      res.json(round);
    } catch (error) {
      console.error("Error correcting round");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      if (error instanceof RoundRefused) {
        return res.status(409).json({ message: error.message });
      }
      res.status(500).json({ message: "Failed to correct round" });
    }
  });

  // GET /api/class-passes/:id/payments - Every payment made for a pass, oldest first
  app.get("/api/class-passes/:id/payments", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      res.json(await storage.getPayments(req.params.id, userId));
    } catch (error) {
      console.error("Error fetching payments");
      res.status(500).json({ message: "Failed to fetch payments" });
    }
  });

  // POST /api/class-passes/add-tax - Add tax to entries that were saved before tax was recorded
  app.post("/api/class-passes/add-tax", isAuthenticated, async (req: any, res) => {
    try {
      await storage.addTax(req.user.claims.sub, addTaxSchema.parse(req.body));
      res.status(204).send();
    } catch (error) {
      console.error("Error adding tax");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to add tax" });
    }
  });

  // PUT /api/payments/:id - Correct a payment's day or amount
  app.put("/api/payments/:id", isAuthenticated, async (req: any, res) => {
    try {
      const correction = paymentCorrectionSchema.parse(req.body);
      const payment = await storage.correctPayment(req.params.id, req.user.claims.sub, correction);
      if (!payment) {
        return res.status(404).json({ message: "Payment not found" });
      }
      res.json(payment);
    } catch (error) {
      console.error("Error correcting payment");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to correct payment" });
    }
  });

  // POST /api/class-passes/:id/archive - Archive a class pass
  app.post("/api/class-passes/:id/archive", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const pass = await storage.getClassPass(req.params.id, userId);
      if (!pass) {
        return res.status(404).json({ message: "Class pass not found" });
      }

      const updatedPass = await storage.archiveClassPass(req.params.id, userId);
      res.json(updatedPass);
    } catch (error) {
      console.error("Error archiving class pass");
      res.status(500).json({ message: "Failed to archive class pass" });
    }
  });

  // POST /api/class-passes/:id/unarchive - Unarchive a class pass
  app.post("/api/class-passes/:id/unarchive", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const pass = await storage.getClassPass(req.params.id, userId);
      if (!pass) {
        return res.status(404).json({ message: "Class pass not found" });
      }

      const updatedPass = await storage.unarchiveClassPass(req.params.id, userId);
      res.json(updatedPass);
    } catch (error) {
      console.error("Error unarchiving class pass");
      res.status(500).json({ message: "Failed to unarchive class pass" });
    }
  });

  // Seasons API Routes - named date ranges for looking at spending

  // GET /api/seasons - The user's seasons, latest first
  app.get("/api/seasons", isAuthenticated, async (req: any, res) => {
    try {
      res.json(await storage.getSeasons(req.user.claims.sub));
    } catch (error) {
      console.error("Error fetching seasons");
      res.status(500).json({ message: "Failed to fetch seasons" });
    }
  });

  // POST /api/seasons - Create a season
  app.post("/api/seasons", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const season = seasonSchema.parse(req.body);
      const overlap = overlappingSeason(season, await storage.getSeasons(userId));
      if (overlap) {
        return res.status(409).json({ message: `This overlaps with ${overlap.name}` });
      }
      res.status(201).json(await storage.createSeason(userId, season));
    } catch (error) {
      console.error("Error creating season");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to create season" });
    }
  });

  // PUT /api/seasons/:id - Replace a season's name, dates and activities
  app.put("/api/seasons/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const season = seasonSchema.parse(req.body);
      const others = (await storage.getSeasons(userId)).filter((other) => other.id !== req.params.id);
      const overlap = overlappingSeason(season, others);
      if (overlap) {
        return res.status(409).json({ message: `This overlaps with ${overlap.name}` });
      }
      const updated = await storage.updateSeason(req.params.id, userId, season);
      if (!updated) {
        return res.status(404).json({ message: "Season not found" });
      }
      res.json(updated);
    } catch (error) {
      console.error("Error updating season");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to update season" });
    }
  });

  // DELETE /api/seasons/:id - Delete a season. Passes, sessions and payments are not touched.
  app.delete("/api/seasons/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!(await storage.deleteSeason(req.params.id, req.user.claims.sub))) {
        return res.status(404).json({ message: "Season not found" });
      }
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting season");
      res.status(500).json({ message: "Failed to delete season" });
    }
  });

  // Usage Sessions API Routes - For usage-based tracking
  
  // POST /api/usage-sessions - Create a new usage session
  app.post("/api/usage-sessions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      // Validate input with schema
      const sessionData = insertUsageSessionSchema.parse({
        ...req.body,
        sessionDate: req.body.sessionDate ? new Date(req.body.sessionDate) : new Date()
      });
      
      // Verify the pass belongs to this user
      const pass = await storage.getClassPass(req.body.passId, userId);
      if (!pass) {
        return res.status(404).json({ message: "Pass not found" });
      }
      
      if (pass.trackingType !== 'usage_based') {
        return res.status(400).json({ message: "This endpoint is only for usage-based passes" });
      }
      
      // Storage layer will handle cost calculation with override if provided
      const newSession = await storage.createUsageSession(
        req.body.passId,
        userId,
        {
          sessionDate: sessionData.sessionDate,
          units: sessionData.units,
          costPerUnit: sessionData.costPerUnit, // Optional override
          taxRate: sessionData.taxRate, // Optional override
          notes: sessionData.notes
        }
      );
      
      res.status(201).json(newSession);
    } catch (error) {
      console.error("Error creating usage session");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to create usage session" });
    }
  });
  
  // PUT /api/usage-sessions/:id - Correct a session; its cost is worked out again
  app.put("/api/usage-sessions/:id", isAuthenticated, async (req: any, res) => {
    try {
      const correction = sessionCorrectionSchema.parse(req.body);
      const session = await storage.correctUsageSession(req.params.id, req.user.claims.sub, correction);
      if (!session) {
        return res.status(404).json({ message: "Session not found" });
      }
      res.json(session);
    } catch (error) {
      console.error("Error correcting usage session");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to correct usage session" });
    }
  });

  // DELETE /api/usage-sessions/:id - Delete a session (user's own only)
  app.delete("/api/usage-sessions/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!(await storage.deleteUsageSession(req.params.id, req.user.claims.sub))) {
        return res.status(404).json({ message: "Session not found" });
      }
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting usage session");
      res.status(500).json({ message: "Failed to delete usage session" });
    }
  });

  // GET /api/class-passes/:passId/sessions - Get all usage sessions for a pass
  app.get("/api/class-passes/:passId/sessions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const sessions = await storage.getUsageSessions(req.params.passId, userId);
      res.json(sessions);
    } catch (error) {
      console.error("Error fetching usage sessions");
      res.status(500).json({ message: "Failed to fetch usage sessions" });
    }
  });

  // POST /api/class-passes/:passId/sessions - Create a new usage session
  app.post("/api/class-passes/:passId/sessions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      // Validate input with schema
      const sessionData = insertUsageSessionSchema.parse({
        ...req.body,
        sessionDate: req.body.sessionDate ? new Date(req.body.sessionDate) : new Date(),
      });

      const newSession = await storage.createUsageSession(req.params.passId, userId, sessionData);
      res.status(201).json(newSession);
    } catch (error) {
      console.error("Error creating usage session");
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data", errors: error.errors });
      }
      if (error instanceof Error) {
        return res.status(400).json({ message: error.message });
      }
      res.status(500).json({ message: "Failed to create usage session" });
    }
  });

  // GET /api/class-passes/:passId/analytics - Get usage analytics for a pass
  app.get("/api/class-passes/:passId/analytics", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const analytics = await storage.getUsageAnalytics(req.params.passId, userId);
      res.json(analytics);
    } catch (error) {
      console.error("Error fetching usage analytics");
      res.status(500).json({ message: "Failed to fetch usage analytics" });
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
