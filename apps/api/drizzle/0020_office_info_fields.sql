-- Phone becomes a list of numbers, starting with the one already saved.
ALTER TABLE "office_info" ADD COLUMN "phones" text[];--> statement-breakpoint
UPDATE "office_info" SET "phones" = ARRAY["phone"];--> statement-breakpoint
ALTER TABLE "office_info" ALTER COLUMN "phones" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "office_info" DROP COLUMN "phone";--> statement-breakpoint
-- Hours become structured. Text that says 24/7 marks the office always open;
-- any other text is kept as the note, with no schedule until an admin adds one.
ALTER TABLE "office_info" ALTER COLUMN "hours" SET DATA TYPE jsonb USING jsonb_build_object(
	'alwaysOpen', "hours" ~* '24\s*/\s*7|24\s*hours',
	'schedule', '[]'::jsonb,
	'note', CASE WHEN "hours" ~* '^\s*open 24/7( for emergencies)?\.?\s*$' THEN NULL ELSE "hours" END
);--> statement-breakpoint
-- Staff becomes a list of roles, split from the old "·", ";" or line-separated text.
ALTER TABLE "office_info" ADD COLUMN "staff_list" jsonb;--> statement-breakpoint
UPDATE "office_info" SET "staff_list" = (
	SELECT coalesce(jsonb_agg(jsonb_build_object('role', left(trim("role"), 80), 'name', NULL)), '[]'::jsonb)
	FROM regexp_split_to_table("staff", '\s*[·;\n]\s*') AS "role"
	WHERE trim("role") <> ''
);--> statement-breakpoint
ALTER TABLE "office_info" DROP COLUMN "staff";--> statement-breakpoint
ALTER TABLE "office_info" RENAME COLUMN "staff_list" TO "staff";--> statement-breakpoint
ALTER TABLE "office_info" ALTER COLUMN "staff" SET NOT NULL;--> statement-breakpoint
-- Facebook is optional and must be a link; text that isn't one is dropped.
ALTER TABLE "office_info" ALTER COLUMN "facebook" DROP NOT NULL;--> statement-breakpoint
UPDATE "office_info" SET "facebook" = NULL
	WHERE "facebook" !~* '^https?://(((www|m|web)\.)?(facebook|fb)\.com|m\.me)/.+';
