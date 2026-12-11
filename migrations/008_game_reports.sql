CREATE TABLE IF NOT EXISTS game_report_enrollment (
  state_id TEXT PRIMARY KEY NOT NULL REFERENCES game_states(id) ON DELETE CASCADE,
  first_turn_id TEXT NOT NULL REFERENCES game_turns(id)
);
--> statement-breakpoint
INSERT INTO game_report_enrollment(state_id,first_turn_id)
SELECT s.id,t.id FROM game_states s JOIN game_turns t ON t.status='ACTIVE'
WHERE s.status='ACTIVE' ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS game_reports_enroll_first_turn
AFTER INSERT ON game_turns WHEN NEW.status='ACTIVE' BEGIN
  INSERT INTO game_report_enrollment(state_id,first_turn_id)
  SELECT id,NEW.id FROM game_states WHERE status='ACTIVE' ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS game_reports_enroll_active_state
AFTER UPDATE OF status ON game_states WHEN NEW.status='ACTIVE' BEGIN
  INSERT INTO game_report_enrollment(state_id,first_turn_id)
  SELECT NEW.id,id FROM game_turns WHERE status='ACTIVE' ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS game_reports (
  id TEXT PRIMARY KEY NOT NULL,
  state_id TEXT NOT NULL REFERENCES game_states(id),
  turn_id TEXT NOT NULL REFERENCES game_turns(id),
  author_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  submitted_at TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','COMPLETED')),
  economy_version INTEGER NOT NULL CHECK(economy_version>0),
  model_version INTEGER NOT NULL CHECK(model_version>0),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  report_baseline TEXT NOT NULL CHECK(json_valid(report_baseline)),
  report_input TEXT NOT NULL CHECK(json_valid(report_input)),
  report_result TEXT CHECK(json_valid(report_result)),
  report_final TEXT CHECK(json_valid(report_final)),
  UNIQUE(state_id,turn_id),
  CHECK ((status='COMPLETED')=(submitted_at IS NOT NULL)),
  CHECK ((status='COMPLETED')=(report_result IS NOT NULL)),
  CHECK ((status='COMPLETED')=(report_final IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS game_reports_state_history ON game_reports(state_id,status,submitted_at DESC,id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS game_reports_turn_status ON game_reports(turn_id,status,state_id);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS game_reports_completed_update
BEFORE UPDATE ON game_reports WHEN OLD.status='COMPLETED' BEGIN
  SELECT RAISE(ABORT,'Completed report is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS game_reports_completed_delete
BEFORE DELETE ON game_reports WHEN OLD.status='COMPLETED' BEGIN
  SELECT RAISE(ABORT,'Completed report is immutable');
END;
