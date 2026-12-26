CREATE TABLE "payments" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pass_id" varchar NOT NULL,
	"kind" text NOT NULL,
	"amount" integer NOT NULL,
	"paid_on" date NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_pass_id_class_passes_id_fk" FOREIGN KEY ("pass_id") REFERENCES "public"."class_passes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payments_pass_id_idx" ON "payments" USING btree ("pass_id");--> statement-breakpoint
-- Give every existing pass one payment for its full cost, on the day it was bought.
-- purchase_date is stored in UTC, so an evening purchase in Toronto would otherwise land on the next day.
INSERT INTO "payments" ("pass_id", "kind", "amount", "paid_on")
SELECT "id", 'purchase', "cost", ("purchase_date" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Toronto')::date
FROM "class_passes"
WHERE "cost" > 0;
