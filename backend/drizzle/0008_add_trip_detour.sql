ALTER TABLE "trips" ADD COLUMN "max_detour_minutes" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "max_detour_strength" "preference_strength" DEFAULT 'must' NOT NULL;