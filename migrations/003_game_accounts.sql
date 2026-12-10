ALTER TABLE users ADD COLUMN login text CHECK (login IS NULL OR login ~ '^[a-z0-9][a-z0-9_-]{2,31}$');
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN role DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_identifier CHECK (login IS NOT NULL OR email IS NOT NULL);
CREATE UNIQUE INDEX users_login_unique ON users(login) WHERE login IS NOT NULL;

CREATE TABLE game_roles (id text PRIMARY KEY, label text NOT NULL, rank integer NOT NULL UNIQUE);
CREATE TABLE game_permissions (id text PRIMARY KEY);
CREATE TABLE game_user_roles (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  role_id text REFERENCES game_roles(id) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE game_role_permissions (
  role_id text REFERENCES game_roles(id) ON DELETE CASCADE,
  permission_id text REFERENCES game_permissions(id) ON DELETE RESTRICT,
  PRIMARY KEY (role_id, permission_id)
);
INSERT INTO game_roles VALUES ('PLAYER','Игрок',10),('EDITOR','Редактор',20),('JUDGE','Судья',30),('ADMIN','Администратор',40),('SUPERADMIN','Ординарий',50);
INSERT INTO game_permissions VALUES
 ('wiki.article.read.restricted'),('wiki.article.read.private'),('wiki.article.create'),('wiki.article.edit'),('wiki.article.publish'),('wiki.article.archive'),('wiki.article.delete'),('wiki.taxonomy.manage'),
 ('state.create'),('state.read.own'),('state.read.all'),('state.edit.own'),('state.edit.all'),('state.activate'),('state.archive'),('state.transfer'),('state.members.manage'),
 ('economy.read.own'),('economy.read.all'),('economy.edit.own'),('economy.edit.all'),
 ('users.manage'),('roles.assign'),('roles.manage'),('audit.read');
INSERT INTO game_role_permissions VALUES
 ('PLAYER','state.create'),('PLAYER','state.read.own'),('PLAYER','state.edit.own'),('PLAYER','economy.read.own'),('PLAYER','economy.edit.own'),
 ('EDITOR','wiki.article.read.restricted'),('EDITOR','wiki.article.create'),('EDITOR','wiki.article.edit'),('EDITOR','wiki.article.publish'),('EDITOR','wiki.article.archive'),
 ('JUDGE','state.read.all'),('JUDGE','state.activate'),('JUDGE','economy.read.all'),
 ('ADMIN','state.read.all'),('ADMIN','state.edit.all'),('ADMIN','state.activate'),('ADMIN','state.archive'),('ADMIN','state.transfer'),('ADMIN','state.members.manage'),
 ('ADMIN','economy.read.all'),('ADMIN','economy.edit.all'),('ADMIN','users.manage'),('ADMIN','roles.assign'),('ADMIN','audit.read'),
 ('ADMIN','wiki.article.read.restricted'),('ADMIN','wiki.article.read.private'),('ADMIN','wiki.article.create'),('ADMIN','wiki.article.edit'),('ADMIN','wiki.article.publish'),('ADMIN','wiki.article.archive'),('ADMIN','wiki.article.delete'),('ADMIN','wiki.taxonomy.manage');
INSERT INTO game_role_permissions SELECT 'SUPERADMIN', id FROM game_permissions;
INSERT INTO game_user_roles SELECT id,'PLAYER' FROM users;
INSERT INTO game_user_roles SELECT id,CASE role WHEN 'Administrator' THEN 'ADMIN' ELSE 'EDITOR' END FROM users WHERE role IS NOT NULL;

CREATE TABLE game_states (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  short_name text NOT NULL CHECK (char_length(short_name) BETWEEN 1 AND 48),
  government text NOT NULL CHECK (char_length(government) BETWEEN 1 AND 100),
  ruler text NOT NULL CHECK (char_length(ruler) BETWEEN 1 AND 100),
  capital text NOT NULL CHECK (char_length(capital) BETWEEN 1 AND 100),
  description text NOT NULL CHECK (char_length(description) <= 1500),
  heraldry_url text,
  colors jsonb CHECK (colors IS NULL OR jsonb_typeof(colors) = 'array'),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ACTIVE','ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX game_states_catalog ON game_states(status,name,id);
CREATE TABLE game_state_members (
  state_id uuid REFERENCES game_states(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  access text NOT NULL CHECK (access IN ('OWNER','MANAGER')),
  PRIMARY KEY (state_id,user_id)
);
CREATE UNIQUE INDEX game_states_one_owner ON game_state_members(state_id) WHERE access='OWNER';
CREATE INDEX game_states_member_lookup ON game_state_members(user_id,state_id);
CREATE TABLE game_state_economies (
  state_id uuid PRIMARY KEY REFERENCES game_states(id) ON DELETE CASCADE,
  model_version integer NOT NULL CHECK (model_version > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  domain jsonb NOT NULL CHECK (jsonb_typeof(domain) = 'object'),
  vassals jsonb NOT NULL CHECK (jsonb_typeof(vassals) = 'object'),
  treasury jsonb NOT NULL CHECK (jsonb_typeof(treasury) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE game_audit (
  id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  object_id text NOT NULL,
  changes jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX game_audit_recent ON game_audit(created_at DESC,id);
CREATE INDEX login_attempts_expiry ON login_attempts(expires_at);
