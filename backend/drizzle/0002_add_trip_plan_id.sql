ALTER TABLE "trips" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_plan_id_unique" UNIQUE("plan_id");