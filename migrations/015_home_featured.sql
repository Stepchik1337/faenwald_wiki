CREATE TABLE home_featured (
  id INTEGER PRIMARY KEY CHECK(id=1),
  version INTEGER NOT NULL DEFAULT 0,
  article_ids TEXT NOT NULL DEFAULT '[]'
    CHECK(json_valid(article_ids) AND json_type(article_ids)='array' AND json_array_length(article_ids)<=3)
);
--> statement-breakpoint
INSERT INTO home_featured(id) VALUES(1);
