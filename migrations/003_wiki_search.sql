CREATE VIRTUAL TABLE articles_fts USING fts5(search_terms, tokenize='unicode61', prefix='2 3');
--> statement-breakpoint
INSERT INTO articles_fts(rowid,search_terms)
SELECT search_id,search_terms FROM articles WHERE status='Published';
--> statement-breakpoint
CREATE TRIGGER articles_fts_insert AFTER INSERT ON articles WHEN NEW.status='Published' BEGIN
  INSERT INTO articles_fts(rowid,search_terms) VALUES(NEW.search_id,NEW.search_terms);
END;
--> statement-breakpoint
CREATE TRIGGER articles_fts_update AFTER UPDATE OF search_terms,status ON articles
WHEN OLD.status IS NOT NEW.status OR OLD.search_terms IS NOT NEW.search_terms BEGIN
  DELETE FROM articles_fts WHERE rowid=OLD.search_id AND OLD.status='Published';
  INSERT INTO articles_fts(rowid,search_terms)
    SELECT NEW.search_id,NEW.search_terms WHERE NEW.status='Published';
END;
--> statement-breakpoint
CREATE TRIGGER articles_fts_delete AFTER DELETE ON articles WHEN OLD.status='Published' BEGIN
  DELETE FROM articles_fts WHERE rowid=OLD.search_id;
END;
