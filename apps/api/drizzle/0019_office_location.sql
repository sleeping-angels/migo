ALTER TABLE "office_info" ADD COLUMN "location" geometry(Point, 4326);--> statement-breakpoint
-- The office's own Google Maps listing, as the responders' map pinned it before.
UPDATE "office_info" SET "location" = 'SRID=4326;POINT(122.2445867 10.6435117)';--> statement-breakpoint
-- The seeded address named the municipal hall; the office is the operations center in Igtuba.
UPDATE "office_info" SET "address" = 'MDRRM Emergency Operation Center, Igtuba, Miagao, Iloilo' WHERE "address" = 'Municipal Hall, Poblacion, Miagao, Iloilo';--> statement-breakpoint
ALTER TABLE "office_info" ALTER COLUMN "location" SET NOT NULL;
