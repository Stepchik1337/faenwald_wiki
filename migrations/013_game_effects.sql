CREATE TABLE game_effects (
  id TEXT PRIMARY KEY NOT NULL,
  state_id TEXT NOT NULL REFERENCES game_states(id) ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK(source IN ('REFORM','MANUAL')),
  verdict_id TEXT UNIQUE REFERENCES game_verdicts(id) ON DELETE RESTRICT,
  received_turn INTEGER NOT NULL REFERENCES game_turns(number) ON DELETE RESTRICT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  request_key TEXT,
  CHECK((source='REFORM' AND verdict_id IS NOT NULL AND request_key IS NULL)
    OR (source='MANUAL' AND verdict_id IS NULL AND request_key IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE game_effect_revisions (
  effect_id TEXT NOT NULL REFERENCES game_effects(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK(version>0),
  metric_id TEXT NOT NULL REFERENCES game_reform_metrics(id) ON DELETE RESTRICT,
  metric_name TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
  description TEXT NOT NULL CHECK(length(description)<=2000),
  magnitude REAL NOT NULL CHECK(magnitude>=0 AND magnitude<=1.7976931348623157e308),
  units TEXT NOT NULL CHECK(units IN ('ABSOLUTE','PERCENT','POINTS','COEFFICIENT')),
  dimension TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('INCREASE','DECREASE')),
  start_turn INTEGER CHECK(start_turn>0),
  end_turn INTEGER CHECK(end_turn>=start_turn),
  revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
  recorded_turn INTEGER NOT NULL REFERENCES game_turns(number) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  verdict_id TEXT,
  verdict_revision INTEGER,
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL,
  PRIMARY KEY(effect_id,version),
  CHECK(start_turn IS NOT NULL OR end_turn IS NULL),
  CHECK((verdict_id IS NULL)=(verdict_revision IS NULL)),
  FOREIGN KEY(verdict_id,verdict_revision) REFERENCES game_reform_results(verdict_id,verdict_revision) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX game_effects_state_source ON game_effects(state_id,source,id);
--> statement-breakpoint
CREATE INDEX game_effect_revisions_temporal ON game_effect_revisions(effect_id,recorded_turn DESC,version DESC);
--> statement-breakpoint
CREATE INDEX game_effect_revisions_metric_period ON game_effect_revisions(metric_id,start_turn,end_turn,effect_id);
--> statement-breakpoint
INSERT INTO game_effects(id,state_id,source,verdict_id,received_turn,created_by,created_at)
SELECT r.verdict_id,r.state_id,'REFORM',r.verdict_id,
  coalesce((SELECT max(q.number)+1 FROM game_turns q JOIN game_turns n ON n.number=q.number+1
    WHERE q.completed_at<=first.published_at AND n.status IN ('ACTIVE','COMPLETED')),t.number),
  first.evaluator_id,first.published_at
FROM game_reform_results r JOIN game_verdicts v ON v.id=r.verdict_id AND v.revision=r.verdict_revision
JOIN game_reform_results first ON first.verdict_id=r.verdict_id AND first.verdict_revision=(
  SELECT min(orig.verdict_revision) FROM game_reform_results orig WHERE orig.verdict_id=r.verdict_id AND orig.outcome='GRANTED')
JOIN game_turns t ON t.id=first.turn_id WHERE r.outcome='GRANTED';
--> statement-breakpoint
INSERT INTO game_effect_revisions
SELECT e.id,1,r.metric_id,json_extract(r.result,'$.metricName'),o.title,'',
  abs(json_extract(r.result,'$.effect')),json_extract(r.result,'$.units'),
  json_extract(r.result,'$.dimension'),json_extract(r.result,'$.direction'),
  NULL,NULL,0,e.received_turn,e.created_by,e.verdict_id,r.verdict_revision,
  'Перенос результата реформы без установленного срока',e.created_at
FROM game_effects e JOIN game_verdicts v ON v.id=e.verdict_id
JOIN game_reform_results r ON r.verdict_id=v.id AND r.verdict_revision=v.revision
JOIN game_order_revisions o ON o.order_id=r.order_id AND o.revision=r.order_revision;
--> statement-breakpoint
INSERT INTO game_permissions(id) VALUES
 ('effects.read.own'),('effects.read.all'),('effects.grant'),('effects.configure'),
 ('effects.correct'),('effects.revoke'),('effects.history.read') ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO game_role_permissions(role_id,permission_id) VALUES
 ('SUPERADMIN','effects.read.own'),('SUPERADMIN','effects.read.all'),('SUPERADMIN','effects.grant'),
 ('SUPERADMIN','effects.configure'),('SUPERADMIN','effects.correct'),('SUPERADMIN','effects.revoke'),
 ('SUPERADMIN','effects.history.read'),('PLAYER','effects.read.own'),('PLAYER','effects.history.read')
 ON CONFLICT DO NOTHING;
