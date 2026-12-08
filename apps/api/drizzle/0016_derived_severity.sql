ALTER TABLE "incident_type" ADD COLUMN "default_severity" "severity_level";--> statement-breakpoint
ALTER TABLE "report" ADD COLUMN "severity_estimated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "incident_type" SET "default_severity" = 'critical' WHERE "code" = 'fire';--> statement-breakpoint
UPDATE "incident_type" SET "default_severity" = 'high' WHERE "code" IN ('flood', 'medical', 'landslide', 'earthquake');--> statement-breakpoint
UPDATE "incident_type" SET "default_severity" = 'moderate' WHERE "code" IN ('accident', 'evacuation');
