-- Written by hand: applies the new storage rule to trips that were saved before it.
UPDATE "trip_stops" SET "place_id" = NULL, "place_source" = NULL, "lat" = NULL, "lng" = NULL, "coordinates_expire_at" = NULL
FROM "trips" WHERE "trips"."id" = "trip_stops"."trip_id" AND ("trips"."status" IN ('completed', 'cancelled') OR "place_source" = 'google');--> statement-breakpoint
UPDATE "trip_stops" SET "coordinates_expire_at" = LEAST("coordinates_expire_at", now() + interval '1 day') WHERE "coordinates_expire_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_stops" ALTER COLUMN "place_source" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."place_source";--> statement-breakpoint
CREATE TYPE "public"."place_source" AS ENUM('tomtom', 'simulated');--> statement-breakpoint
ALTER TABLE "trip_stops" ALTER COLUMN "place_source" SET DATA TYPE "public"."place_source" USING "place_source"::"public"."place_source";