CREATE TABLE IF NOT EXISTS game_metric_visibility (
  metric_id TEXT PRIMARY KEY NOT NULL,
  visibility TEXT NOT NULL CHECK(visibility IN ('OFF','PUBLIC','PLAYER','ADMIN')),
  revision INTEGER NOT NULL CHECK(revision > 0)
);
--> statement-breakpoint
INSERT INTO game_permissions(id) VALUES ('analytics.settings'),('analytics.read.restricted') ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO game_role_permissions(role_id,permission_id) VALUES
  ('SUPERADMIN','analytics.settings'),('SUPERADMIN','analytics.read.restricted') ON CONFLICT DO NOTHING;
