CREATE TABLE IF NOT EXISTS game_report_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  report_id TEXT NOT NULL REFERENCES game_reports(id),
  reviewer_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK(status IN ('SEEN','ATTENTION')),
  comment TEXT NOT NULL DEFAULT '' CHECK(length(comment)<=2000),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS game_report_reviews_history ON game_report_reviews(report_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS game_reports_state_activity ON game_reports(state_id,updated_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS game_states_status_name ON game_states(status,name,id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS game_states_activity ON game_states(updated_at DESC,id);
