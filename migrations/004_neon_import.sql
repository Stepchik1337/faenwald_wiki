CREATE TABLE neon_import (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  completed_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
);
