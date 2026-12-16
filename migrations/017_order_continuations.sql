CREATE TABLE IF NOT EXISTS game_order_continuations (
  order_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  continuation TEXT NOT NULL,
  PRIMARY KEY(order_id, revision),
  FOREIGN KEY(order_id, revision) REFERENCES game_order_revisions(order_id, revision) ON DELETE RESTRICT
);
