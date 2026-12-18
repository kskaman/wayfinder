ALTER TABLE "evaluation_events" ALTER COLUMN "outcome" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."evaluation_outcome";--> statement-breakpoint
CREATE TYPE "public"."evaluation_outcome" AS ENUM('success', 'failure');--> statement-breakpoint
ALTER TABLE "evaluation_events" ALTER COLUMN "outcome" SET DATA TYPE "public"."evaluation_outcome" USING "outcome"::"public"."evaluation_outcome";--> statement-breakpoint
ALTER TABLE "trips" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "trips" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."trip_status";--> statement-breakpoint
CREATE TYPE "public"."trip_status" AS ENUM('confirmed', 'active', 'completed', 'cancelled');--> statement-breakpoint
ALTER TABLE "trips" ALTER COLUMN "status" SET DATA TYPE "public"."trip_status" USING "status"::"public"."trip_status";