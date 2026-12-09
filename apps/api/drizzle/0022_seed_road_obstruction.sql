-- Fallen trees, debris and washed-out roads that cut off a barangay. Moderate
-- by default: access matters, but no one is in danger until someone is hurt,
-- which raises it to high. Skipped if an admin already added the type.
INSERT INTO "incident_type" ("code", "name", "default_severity") VALUES
	('road_obstruction', 'Road obstruction', 'moderate')
ON CONFLICT ("code") DO NOTHING;
