CREATE TABLE game_reform_metrics (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  units TEXT NOT NULL CHECK(units IN ('ABSOLUTE','PERCENT','POINTS','COEFFICIENT')),
  dimension TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('INCREASE','DECREASE')),
  binding TEXT UNIQUE,
  active INTEGER NOT NULL CHECK(active IN (0,1)),
  position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 9999),
  version INTEGER NOT NULL CHECK(version>0)
);
--> statement-breakpoint
CREATE TABLE game_reform_ranges (
  metric_id TEXT NOT NULL REFERENCES game_reform_metrics(id) ON DELETE RESTRICT,
  category TEXT NOT NULL CHECK(category IN ('small','medium','large')),
  minimum REAL NOT NULL CHECK(minimum>=0 AND minimum<=1.7976931348623157e308),
  maximum REAL NOT NULL CHECK(maximum>=minimum AND maximum<=1.7976931348623157e308),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  PRIMARY KEY(metric_id,category)
);
--> statement-breakpoint
CREATE TABLE game_reform_criteria_draft (
  id INTEGER PRIMARY KEY CHECK(id=1),
  version INTEGER NOT NULL CHECK(version>0),
  draft TEXT NOT NULL CHECK(json_valid(draft))
);
--> statement-breakpoint
INSERT INTO game_reform_criteria_draft VALUES(1,1,'[]');
--> statement-breakpoint
CREATE TABLE game_reform_criteria_versions (
  version INTEGER PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  published_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE game_reform_criteria (
  version INTEGER NOT NULL REFERENCES game_reform_criteria_versions(version) ON DELETE RESTRICT,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(points BETWEEN 1 AND 100),
  position INTEGER NOT NULL,
  PRIMARY KEY(version,id)
);
--> statement-breakpoint
CREATE TABLE game_reform_results (
  verdict_id TEXT NOT NULL,
  verdict_revision INTEGER NOT NULL,
  order_id TEXT NOT NULL,
  order_revision INTEGER NOT NULL,
  state_id TEXT NOT NULL REFERENCES game_states(id) ON DELETE RESTRICT,
  turn_id TEXT NOT NULL REFERENCES game_turns(id) ON DELETE RESTRICT,
  evaluator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  metric_id TEXT REFERENCES game_reform_metrics(id) ON DELETE RESTRICT,
  criteria_version INTEGER REFERENCES game_reform_criteria_versions(version) ON DELETE RESTRICT,
  outcome TEXT NOT NULL CHECK(outcome IN ('GRANTED','REJECTED')),
  result TEXT NOT NULL CHECK(json_valid(result)),
  published_at TEXT NOT NULL,
  PRIMARY KEY(verdict_id,verdict_revision),
  FOREIGN KEY(verdict_id,verdict_revision) REFERENCES game_verdict_revisions(verdict_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY(order_id,order_revision) REFERENCES game_order_revisions(order_id,revision) ON DELETE RESTRICT,
  CHECK((outcome='GRANTED' AND metric_id IS NOT NULL AND criteria_version IS NOT NULL)
    OR (outcome='REJECTED' AND metric_id IS NULL AND criteria_version IS NULL))
);
--> statement-breakpoint
CREATE INDEX game_reform_results_state_date ON game_reform_results(state_id,published_at DESC,verdict_id);
--> statement-breakpoint
INSERT INTO game_permissions(id) VALUES ('reforms.read'),('reforms.manage'),('reforms.evaluate') ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO game_role_permissions(role_id,permission_id) VALUES
 ('SUPERADMIN','reforms.read'),('SUPERADMIN','reforms.manage'),('SUPERADMIN','reforms.evaluate'),('PLAYER','reforms.read')
 ON CONFLICT DO NOTHING;
