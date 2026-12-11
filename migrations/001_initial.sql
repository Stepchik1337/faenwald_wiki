CREATE TABLE users (id text NOT NULL PRIMARY KEY, email text UNIQUE, name text NOT NULL, password_hash text NOT NULL, role text CHECK(role IN ('Administrator','Editor')), created_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
 login text CHECK(login IS NULL OR (length(login) BETWEEN 3 AND 32
   AND login GLOB '[a-z0-9]*' AND login NOT GLOB '*[^a-z0-9_-]*')),
 CHECK(login IS NOT NULL OR email IS NOT NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX users_login_unique ON users(login) WHERE login IS NOT NULL;
--> statement-breakpoint
CREATE TABLE categories (id text NOT NULL PRIMARY KEY, name text NOT NULL, space text NOT NULL CHECK(space IN ('Lore','Rules','Archive')), parent_id text REFERENCES categories(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED, CHECK(parent_id IS NOT id), UNIQUE(space,parent_id,name));
--> statement-breakpoint
CREATE UNIQUE INDEX categories_root_name ON categories(space,name) WHERE parent_id IS NULL;
--> statement-breakpoint
CREATE TABLE tags (id text NOT NULL PRIMARY KEY, name text UNIQUE NOT NULL);
--> statement-breakpoint
CREATE TABLE articles (
 search_id INTEGER PRIMARY KEY,
 id text NOT NULL UNIQUE, public_id text UNIQUE NOT NULL,
 draft text NOT NULL, published text, status text NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Published','Archived')),
 access text NOT NULL DEFAULT 'Public' CHECK(access IN ('Public','Restricted','Administrator only')),
 version integer NOT NULL DEFAULT 1, revision integer NOT NULL DEFAULT 0,
 author_id text NOT NULL REFERENCES users(id), created_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'), updated_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'), published_at text,
 search_text text NOT NULL DEFAULT '',
 search_terms text NOT NULL DEFAULT '',
 draft_category_id text REFERENCES categories(id) ON DELETE RESTRICT,
 published_category_id text REFERENCES categories(id) ON DELETE RESTRICT,
 CHECK(json_valid(draft)), CHECK(published IS NULL OR json_valid(published))
);
--> statement-breakpoint
CREATE TABLE article_public_sequence (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 last_value INTEGER NOT NULL CHECK(last_value>=0)
);
--> statement-breakpoint
INSERT INTO article_public_sequence VALUES(1,0);
--> statement-breakpoint
CREATE INDEX articles_draft_category ON articles(draft_category_id);
--> statement-breakpoint
CREATE INDEX articles_published_category ON articles(published_category_id);
--> statement-breakpoint
CREATE TABLE tag_redirects (old_id text NOT NULL PRIMARY KEY, target_id text NOT NULL REFERENCES tags(id));
--> statement-breakpoint
CREATE INDEX articles_public ON articles(status,access);
--> statement-breakpoint
CREATE INDEX articles_category ON articles((published->>'categoryId'));
--> statement-breakpoint
CREATE TABLE article_tags (article_id text NOT NULL REFERENCES articles(id), tag_id text NOT NULL REFERENCES tags(id) ON DELETE RESTRICT, PRIMARY KEY(article_id,tag_id));
--> statement-breakpoint
CREATE TABLE aliases (article_id text NOT NULL REFERENCES articles(id), name text NOT NULL, PRIMARY KEY(article_id,name));
--> statement-breakpoint
CREATE INDEX aliases_name ON aliases(lower(name));
--> statement-breakpoint
CREATE TABLE redirects (path text NOT NULL PRIMARY KEY, article_id text NOT NULL REFERENCES articles(id));
--> statement-breakpoint
CREATE TABLE article_links (source_id text REFERENCES articles(id), target_id text REFERENCES articles(id), target_label text NOT NULL, section text NOT NULL DEFAULT '', snippet text NOT NULL DEFAULT '', UNIQUE(source_id,target_label,section));
--> statement-breakpoint
CREATE INDEX article_links_target ON article_links(target_id);
--> statement-breakpoint
CREATE TABLE entity_relations (id text NOT NULL PRIMARY KEY, source_id text NOT NULL REFERENCES articles(id), target_id text NOT NULL REFERENCES articles(id), type text NOT NULL, metadata text NOT NULL DEFAULT '{}' CHECK(json_valid(metadata)), starts text, ends text, UNIQUE(source_id,target_id,type));
--> statement-breakpoint
CREATE TABLE article_revisions (id text NOT NULL PRIMARY KEY, article_id text NOT NULL REFERENCES articles(id), number integer NOT NULL, snapshot text NOT NULL CHECK(json_valid(snapshot)), author_id text NOT NULL REFERENCES users(id), comment text NOT NULL, created_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'), UNIQUE(article_id,number));
--> statement-breakpoint
CREATE TABLE media_assets (id text NOT NULL PRIMARY KEY, url text NOT NULL, alt text NOT NULL, mime text NOT NULL, bytes integer NOT NULL CHECK(bytes BETWEEN 0 AND 5242880), author_id text NOT NULL REFERENCES users(id));
--> statement-breakpoint
CREATE TABLE login_attempts (key text NOT NULL PRIMARY KEY, count integer NOT NULL, expires_at text NOT NULL);
--> statement-breakpoint

CREATE TABLE game_roles (id text NOT NULL PRIMARY KEY, label text NOT NULL, rank integer NOT NULL UNIQUE);
--> statement-breakpoint
CREATE TABLE game_permissions (id text NOT NULL PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE game_user_roles (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id text NOT NULL REFERENCES game_roles(id) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, role_id)
);
--> statement-breakpoint
CREATE TABLE game_role_permissions (
  role_id text NOT NULL REFERENCES game_roles(id) ON DELETE CASCADE,
  permission_id text NOT NULL REFERENCES game_permissions(id) ON DELETE RESTRICT,
  PRIMARY KEY (role_id, permission_id)
);
--> statement-breakpoint
CREATE TABLE game_states (
  id text NOT NULL PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  short_name text NOT NULL CHECK (length(short_name) BETWEEN 1 AND 48),
  government text NOT NULL CHECK (length(government) BETWEEN 1 AND 100),
  ruler text NOT NULL CHECK (length(ruler) BETWEEN 1 AND 100),
  capital text NOT NULL CHECK (length(capital) BETWEEN 1 AND 100),
  description text NOT NULL CHECK (length(description) <= 1500),
  heraldry_url text,
  colors text CHECK (colors IS NULL OR json_type(colors) = 'array'),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ACTIVE','ARCHIVED')),
  created_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  updated_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
);
--> statement-breakpoint
CREATE INDEX game_states_catalog ON game_states(status,name,id);
--> statement-breakpoint
CREATE TABLE game_state_members (
  state_id text NOT NULL REFERENCES game_states(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  access text NOT NULL CHECK (access IN ('OWNER','MANAGER')),
  PRIMARY KEY (state_id,user_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX game_states_one_owner ON game_state_members(state_id) WHERE access='OWNER';
--> statement-breakpoint
CREATE INDEX game_states_member_lookup ON game_state_members(user_id,state_id);
--> statement-breakpoint
CREATE TABLE game_state_economies (
  state_id text NOT NULL PRIMARY KEY REFERENCES game_states(id) ON DELETE CASCADE,
  model_version integer NOT NULL CHECK (model_version > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  domain text NOT NULL CHECK (json_type(domain) = 'object'),
  vassals text NOT NULL CHECK (json_type(vassals) = 'object'),
  treasury text NOT NULL CHECK (json_type(treasury) = 'object'),
  updated_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
);
--> statement-breakpoint
CREATE TABLE game_audit (
  id text NOT NULL PRIMARY KEY,
  actor_id text NOT NULL REFERENCES users(id),
  action text NOT NULL,
  object_id text NOT NULL,
  changes text NOT NULL CHECK(json_valid(changes)),
  created_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
);
--> statement-breakpoint
CREATE INDEX game_audit_recent ON game_audit(created_at DESC,id);
--> statement-breakpoint
CREATE INDEX login_attempts_expiry ON login_attempts(expires_at);
