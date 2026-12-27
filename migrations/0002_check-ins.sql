CREATE TABLE "check_ins" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pass_id" varchar NOT NULL,
	"visited_on" date NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Nothing in the app has ever written to class_bookings. Stop, and undo everything above, if it isn't empty.
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM "class_bookings") THEN
		RAISE EXCEPTION 'class_bookings is not empty';
	END IF;
END $$;--> statement-breakpoint
DROP TABLE "class_bookings";--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_pass_id_class_passes_id_fk" FOREIGN KEY ("pass_id") REFERENCES "public"."class_passes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "check_ins_pass_id_idx" ON "check_ins" USING btree ("pass_id");