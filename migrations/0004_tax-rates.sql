ALTER TABLE "class_passes" ADD COLUMN "tax_rate" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "tax_rate" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_sessions" ADD COLUMN "tax_rate" double precision DEFAULT 0 NOT NULL;