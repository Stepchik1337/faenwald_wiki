CREATE TABLE game_economy_modifier_rules (
  metric_id TEXT NOT NULL REFERENCES game_reform_metrics(id),
  version INTEGER NOT NULL CHECK(version > 0),
  turn INTEGER NOT NULL CHECK(turn > 0),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  target TEXT NOT NULL CHECK(target IN ('domain','vassals')),
  field TEXT NOT NULL CHECK(field IN ('growth','productivity','exploitation','technology','wealthModifier')),
  operation TEXT NOT NULL CHECK(operation IN ('ABSOLUTE','POINTS','COEFFICIENT','ADD_PERCENT','MULTIPLY_PERCENT')),
  min REAL,
  max REAL,
  units TEXT NOT NULL,
  dimension TEXT NOT NULL,
  PRIMARY KEY(metric_id,version)
);
--> statement-breakpoint
CREATE INDEX game_economy_modifier_rules_history ON game_economy_modifier_rules(metric_id,turn DESC,version DESC);
--> statement-breakpoint
ALTER TABLE game_reports ADD COLUMN modifier_revision TEXT;
