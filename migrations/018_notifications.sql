CREATE TABLE IF NOT EXISTS game_notifications (
 id INTEGER PRIMARY KEY,
 recipient TEXT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL,
 source TEXT NOT NULL,
 state_id TEXT NOT NULL REFERENCES game_states(id),
 version INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 read_at TEXT,
 UNIQUE(recipient,kind,source,version)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS notifications_unread ON game_notifications(recipient,read_at,created_at DESC,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS notifications_recent ON game_notifications(recipient,created_at DESC,id DESC);
