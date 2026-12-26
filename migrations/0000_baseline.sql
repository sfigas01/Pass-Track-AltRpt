-- Safe to run on a database already created with db:push: existing objects are left alone.
CREATE TABLE IF NOT EXISTS "class_bookings" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pass_id" varchar NOT NULL,
	"class_name" text NOT NULL,
	"instructor_name" text,
	"class_date" timestamp NOT NULL,
	"checked_in" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "class_passes" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar NOT NULL,
	"studio_name" text NOT NULL,
	"tracking_type" text DEFAULT 'class_pack' NOT NULL,
	"total_classes" integer,
	"remaining_classes" integer,
	"unit_type" text,
	"cost_per_unit" integer,
	"membership_fee" integer,
	"membership_period" text,
	"purchase_date" timestamp NOT NULL,
	"expiration_date" timestamp,
	"cost" integer NOT NULL,
	"notes" text,
	"archived" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sessions" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" jsonb NOT NULL,
	"expire" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "usage_sessions" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pass_id" varchar NOT NULL,
	"session_date" timestamp NOT NULL,
	"units" double precision NOT NULL,
	"cost_per_unit" integer NOT NULL,
	"cost" integer NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar,
	"first_name" varchar,
	"last_name" varchar,
	"profile_image_url" varchar,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "class_passes" ADD CONSTRAINT "class_passes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "usage_sessions" ADD CONSTRAINT "usage_sessions_pass_id_class_passes_id_fk" FOREIGN KEY ("pass_id") REFERENCES "public"."class_passes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "sessions" USING btree ("expire");
