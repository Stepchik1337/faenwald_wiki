CREATE TABLE battle_rules (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 published INTEGER NOT NULL CHECK(published IN (0,1)),
 author TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL,
 checksum TEXT NOT NULL,
 config TEXT NOT NULL CHECK(json_valid(config)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
--> statement-breakpoint
CREATE INDEX battle_rules_latest ON battle_rules(published,id DESC);
