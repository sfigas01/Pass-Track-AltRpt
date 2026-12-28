ALTER TABLE "class_passes" ADD COLUMN "weekly_free_units" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "class_passes" ADD COLUMN "weekly_free_from" date;--> statement-breakpoint
ALTER TABLE "usage_sessions" ADD COLUMN "free_units" double precision DEFAULT 0 NOT NULL;