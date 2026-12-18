ALTER TABLE "trip_stops" ADD COLUMN "optional" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_stops" ADD COLUMN "accessible_parking" "preference_strength";--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "arrive_by_strength" "preference_strength" DEFAULT 'must' NOT NULL;