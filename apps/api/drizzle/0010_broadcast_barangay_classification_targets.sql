CREATE TYPE "public"."barangay_land_type" AS ENUM('coastal', 'upland');--> statement-breakpoint
ALTER TABLE "broadcast" ADD COLUMN "target_hazards" "hazard_type"[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "broadcast" ADD COLUMN "target_land_types" "barangay_land_type"[] DEFAULT '{}' NOT NULL;