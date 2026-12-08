ALTER TABLE categories DROP CONSTRAINT categories_space_parent_id_name_key;
ALTER TABLE categories ADD CONSTRAINT categories_unique_name UNIQUE NULLS NOT DISTINCT(space,parent_id,name);
ALTER TABLE categories ADD CONSTRAINT categories_not_self_parent CHECK(parent_id IS DISTINCT FROM id);
ALTER TABLE articles ADD COLUMN draft_category_id uuid REFERENCES categories(id) ON DELETE RESTRICT;
ALTER TABLE articles ADD COLUMN published_category_id uuid REFERENCES categories(id) ON DELETE RESTRICT;
UPDATE articles SET draft_category_id=(draft->>'categoryId')::uuid,published_category_id=(published->>'categoryId')::uuid;
CREATE INDEX articles_draft_category ON articles(draft_category_id);
CREATE INDEX articles_published_category ON articles(published_category_id);
CREATE TABLE tag_redirects (old_id uuid PRIMARY KEY, target_id uuid NOT NULL REFERENCES tags(id));
