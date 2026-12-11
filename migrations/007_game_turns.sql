CREATE TABLE IF NOT EXISTS game_turns (
  id TEXT PRIMARY KEY NOT NULL,
  number INTEGER NOT NULL UNIQUE CHECK (number > 0),
  name TEXT CHECK (length(name) BETWEEN 1 AND 120),
  start_year INTEGER NOT NULL,
  end_year INTEGER NOT NULL CHECK (end_year > start_year),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL CHECK (ends_at > starts_at),
  status TEXT NOT NULL CHECK (status IN ('PLANNED','ACTIVE','COMPLETED')),
  completed_at TEXT,
  CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS game_turns_single_active ON game_turns(status) WHERE status = 'ACTIVE';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS game_turns_single_planned ON game_turns(status) WHERE status = 'PLANNED';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS game_calendar (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  years_per_turn INTEGER NOT NULL CHECK (years_per_turn BETWEEN 1 AND 100),
  interval_hours INTEGER NOT NULL CHECK (interval_hours BETWEEN 1 AND 8760),
  time_zone TEXT NOT NULL,
  paused_at TEXT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS game_state_turn_progress (
  state_id TEXT PRIMARY KEY NOT NULL REFERENCES game_states(id) ON DELETE CASCADE,
  last_completed_turn_id TEXT NOT NULL REFERENCES game_turns(id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS game_audit_system (
  id TEXT PRIMARY KEY NOT NULL,
  action TEXT NOT NULL,
  object_id TEXT NOT NULL REFERENCES game_turns(id),
  changes TEXT NOT NULL CHECK (json_valid(changes)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS game_audit_system_recent ON game_audit_system(created_at DESC,id);
--> statement-breakpoint
CREATE VIEW IF NOT EXISTS game_audit_events AS
  SELECT id,actor_id,action,object_id,changes,created_at FROM game_audit
  UNION ALL
  SELECT id,NULL AS actor_id,action,object_id,changes,created_at FROM game_audit_system;
