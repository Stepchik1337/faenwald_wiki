CREATE TABLE game_orders (
  id TEXT PRIMARY KEY NOT NULL,
  state_id TEXT NOT NULL REFERENCES game_states(id) ON DELETE RESTRICT,
  turn_id TEXT NOT NULL REFERENCES game_turns(id) ON DELETE RESTRICT,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assignee_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK(status IN ('SUBMITTED','REVIEW','RETURNED','RESOLVED','WITHDRAWN')),
  visibility TEXT NOT NULL DEFAULT 'PRIVATE' CHECK(visibility IN ('PRIVATE','PUBLIC')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
  created_at TEXT NOT NULL,
  submitted_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE game_order_revisions (
  order_id TEXT NOT NULL REFERENCES game_orders(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK(revision>0),
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 24000),
  created_at TEXT NOT NULL,
  PRIMARY KEY(order_id,revision)
);
--> statement-breakpoint
CREATE TABLE game_verdicts (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL UNIQUE REFERENCES game_orders(id) ON DELETE RESTRICT,
  draft_body TEXT NOT NULL CHECK(length(draft_body)<=24000),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE game_verdict_revisions (
  verdict_id TEXT NOT NULL REFERENCES game_verdicts(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK(revision>0),
  order_id TEXT NOT NULL,
  order_revision INTEGER NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 24000),
  published_at TEXT NOT NULL,
  PRIMARY KEY(verdict_id,revision),
  FOREIGN KEY(order_id,order_revision) REFERENCES game_order_revisions(order_id,revision) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE game_order_history (
  order_id TEXT NOT NULL REFERENCES game_orders(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK(status IN ('SUBMITTED','REVIEW','RETURNED','RESOLVED','WITHDRAWN')),
  reason TEXT CHECK(length(reason)<=2000),
  created_at TEXT NOT NULL,
  PRIMARY KEY(order_id,version)
);
--> statement-breakpoint
CREATE INDEX game_orders_state_date ON game_orders(state_id,submitted_at DESC,id);
--> statement-breakpoint
CREATE INDEX game_orders_queue ON game_orders(status,submitted_at DESC,id);
--> statement-breakpoint
CREATE INDEX game_orders_assignee ON game_orders(assignee_id,status,submitted_at DESC,id);
--> statement-breakpoint
INSERT INTO game_permissions(id) VALUES
 ('orders.read.own'),('orders.create'),('orders.revise'),('orders.withdraw'),
 ('orders.read.all'),('orders.review'),('orders.assign'),('verdicts.draft'),
 ('verdicts.publish'),('verdicts.correct'),('orders.visibility.manage')
 ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO game_role_permissions(role_id,permission_id)
 SELECT 'SUPERADMIN',id FROM game_permissions WHERE id LIKE 'orders.%' OR id LIKE 'verdicts.%'
 ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO game_role_permissions(role_id,permission_id) VALUES
 ('PLAYER','orders.read.own'),('PLAYER','orders.create'),('PLAYER','orders.revise'),('PLAYER','orders.withdraw')
 ON CONFLICT DO NOTHING;
