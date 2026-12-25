CREATE TABLE province (
  id INTEGER PRIMARY KEY CHECK(id > 0),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  aliases TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(aliases) AND json_type(aliases)='array'),
  kind TEXT NOT NULL CHECK(kind IN ('land','island','archipelago')),
  article_id TEXT REFERENCES articles(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
);
--> statement-breakpoint
CREATE TRIGGER province_identity BEFORE UPDATE ON province
WHEN NEW.id <> OLD.id
BEGIN SELECT RAISE(ABORT,'immutable province id'); END;
--> statement-breakpoint
CREATE TRIGGER province_keep BEFORE DELETE ON province
BEGIN SELECT RAISE(ABORT,'archive province instead'); END;
--> statement-breakpoint
CREATE TABLE province_geometry (
  map_version INTEGER NOT NULL CHECK(map_version > 0),
  province_id INTEGER NOT NULL REFERENCES province(id) ON DELETE RESTRICT,
  geometry TEXT NOT NULL CHECK(json_valid(geometry)),
  PRIMARY KEY(map_version, province_id)
);
