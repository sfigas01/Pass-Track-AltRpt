ALTER TABLE "class_passes" ADD COLUMN "free_rounds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "class_passes" ADD COLUMN "courses" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_sessions" ADD COLUMN "paid_from" text DEFAULT 'extra' NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_sessions" ADD COLUMN "balance_used" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_sessions" ADD COLUMN "course" text;--> statement-breakpoint
ALTER TABLE "usage_sessions" ADD COLUMN "rate_name" text;