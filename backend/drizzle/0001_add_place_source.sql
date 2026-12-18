CREATE TYPE "public"."place_source" AS ENUM('google', 'tomtom', 'simulated');--> statement-breakpoint
ALTER TABLE "trip_stops" ADD COLUMN "place_source" "place_source";--> statement-breakpoint
ALTER TABLE "trip_stops" ADD CONSTRAINT "trip_stops_place_complete" CHECK (num_nonnulls("trip_stops"."place_id", "trip_stops"."place_source") IN (0, 2));