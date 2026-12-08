CREATE SEQUENCE article_public_sequence;
CREATE TABLE users (id uuid PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL, password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('Administrator','Editor')), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE categories (id uuid PRIMARY KEY, name text NOT NULL, space text NOT NULL CHECK(space IN ('Lore','Rules','Archive')), parent_id uuid REFERENCES categories(id) ON DELETE RESTRICT, UNIQUE(space,parent_id,name));
CREATE TABLE tags (id uuid PRIMARY KEY, name text UNIQUE NOT NULL);
CREATE TABLE articles (
 id uuid PRIMARY KEY, public_id text UNIQUE NOT NULL DEFAULT ('FW-ART-' || lpad(nextval('article_public_sequence')::text,6,'0')),
 draft jsonb NOT NULL, published jsonb, status text NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Published','Archived')),
 access text NOT NULL DEFAULT 'Public' CHECK(access IN ('Public','Restricted','Administrator only')),
 version integer NOT NULL DEFAULT 1, revision integer NOT NULL DEFAULT 0,
 author_id uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz,
 search_text text NOT NULL DEFAULT '', search_vector tsvector GENERATED ALWAYS AS (to_tsvector('russian', search_text)) STORED
);
CREATE INDEX articles_search ON articles USING gin(search_vector);
CREATE INDEX articles_public ON articles(status,access);
CREATE INDEX articles_category ON articles((published->>'categoryId'));
CREATE TABLE article_tags (article_id uuid REFERENCES articles(id), tag_id uuid REFERENCES tags(id) ON DELETE RESTRICT, PRIMARY KEY(article_id,tag_id));
CREATE TABLE aliases (article_id uuid REFERENCES articles(id), name text NOT NULL, PRIMARY KEY(article_id,name));
CREATE INDEX aliases_name ON aliases(lower(name));
CREATE TABLE redirects (path text PRIMARY KEY, article_id uuid NOT NULL REFERENCES articles(id));
CREATE TABLE article_links (source_id uuid REFERENCES articles(id), target_id uuid REFERENCES articles(id), target_label text NOT NULL, section text NOT NULL DEFAULT '', snippet text NOT NULL DEFAULT '', UNIQUE(source_id,target_label,section));
CREATE INDEX article_links_target ON article_links(target_id);
CREATE TABLE entity_relations (id uuid PRIMARY KEY, source_id uuid NOT NULL REFERENCES articles(id), target_id uuid NOT NULL REFERENCES articles(id), type text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', starts text, ends text, UNIQUE(source_id,target_id,type));
CREATE TABLE article_revisions (id uuid PRIMARY KEY, article_id uuid NOT NULL REFERENCES articles(id), number integer NOT NULL, snapshot jsonb NOT NULL, author_id uuid NOT NULL REFERENCES users(id), comment text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(article_id,number));
CREATE TABLE media_assets (id uuid PRIMARY KEY, url text NOT NULL, alt text NOT NULL, mime text NOT NULL, bytes integer NOT NULL CHECK(bytes BETWEEN 0 AND 5242880), author_id uuid NOT NULL REFERENCES users(id));
CREATE TABLE login_attempts (key text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL);
