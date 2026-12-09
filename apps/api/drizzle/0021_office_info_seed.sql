-- The first seed's phone, Facebook page and staff were placeholders. Replace
-- them on a row no admin has edited: the numbers on the municipality's
-- emergency contacts page, the MDRRMO's composition under RA 10121 Section 12,
-- 24/7 operations with weekday office hours, and no Facebook page until one is
-- confirmed. Matches `defaultOfficeInfo` in packages/shared/src/info/office.ts.
UPDATE "office_info" SET
	"phones" = ARRAY['(033) 337-6249', '0966 243 0331', '0963 986 6435'],
	"hours" = '{"alwaysOpen": true, "schedule": [{"day": "mon", "opens": "08:00", "closes": "17:00"}, {"day": "tue", "opens": "08:00", "closes": "17:00"}, {"day": "wed", "opens": "08:00", "closes": "17:00"}, {"day": "thu", "opens": "08:00", "closes": "17:00"}, {"day": "fri", "opens": "08:00", "closes": "17:00"}], "note": null}'::jsonb,
	"facebook" = NULL,
	"staff" = '[{"role": "MDRRM Officer (head)", "name": null}, {"role": "Administration and Training", "name": null}, {"role": "Research and Planning", "name": null}, {"role": "Operations and Warning", "name": null}]'::jsonb
WHERE "updated_by" IS NULL;
