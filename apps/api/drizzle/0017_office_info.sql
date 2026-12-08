CREATE TABLE "office_info" (
	"id" uuid PRIMARY KEY DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"hours" text NOT NULL,
	"phone" text NOT NULL,
	"facebook" text NOT NULL,
	"staff" text NOT NULL,
	"updated_by" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "office_info" ADD CONSTRAINT "office_info_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "office_info_updated_by_idx" ON "office_info" USING btree ("updated_by");--> statement-breakpoint
INSERT INTO "office_info" ("id", "name", "address", "hours", "phone", "facebook", "staff") VALUES
	('00000000-0000-4000-8000-000000000001', 'MDRRMO Miagao', 'Municipal Hall, Poblacion, Miagao, Iloilo', 'Open 24/7 for emergencies', '(033) 315-0000', 'MIGO Miagao page', 'Head: MDRRM Officer · Operations · Admin');
