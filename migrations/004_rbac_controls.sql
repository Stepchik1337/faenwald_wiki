ALTER TABLE users ADD COLUMN suspended boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN session_epoch integer NOT NULL DEFAULT 0 CHECK(session_epoch >= 0);
ALTER TABLE game_roles ADD COLUMN description text NOT NULL DEFAULT '';
ALTER TABLE game_roles ADD COLUMN system boolean NOT NULL DEFAULT true;
ALTER TABLE game_roles DROP CONSTRAINT game_roles_rank_key;
CREATE TABLE game_user_permissions (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  permission_id text REFERENCES game_permissions(id) ON DELETE RESTRICT,
  scope text NOT NULL DEFAULT 'GLOBAL',
  scope_id text NOT NULL DEFAULT '',
  CHECK ((scope='GLOBAL' AND scope_id='') OR (scope='STATE' AND scope_id<>'')),
  PRIMARY KEY(user_id,permission_id,scope,scope_id)
);
INSERT INTO game_permissions VALUES
 ('users.read'),('users.suspend'),('users.reactivate'),('roles.read'),('roles.create'),('roles.edit'),('roles.delete'),('roles.revoke'),
 ('permissions.read'),('permissions.grant'),('permissions.revoke'),('reports.read.own'),('reports.read.all'),('reports.submit'),('reports.review'),
 ('reports.correct'),('map.province.edit'),('map.ownership.edit'),('map.army.manage.own'),('map.army.manage.all'),('map.army.read.restricted'),('turns.manage')
 ON CONFLICT DO NOTHING;
INSERT INTO game_role_permissions
 SELECT 'SUPERADMIN', id FROM game_permissions ON CONFLICT DO NOTHING;
INSERT INTO game_role_permissions VALUES
 ('ADMIN','users.read'),('ADMIN','users.suspend'),('ADMIN','users.reactivate'),('ADMIN','roles.read'),('ADMIN','roles.revoke'),('ADMIN','reports.read.all'),('ADMIN','reports.review'),
 ('PLAYER','reports.read.own'),('PLAYER','reports.submit'),('JUDGE','reports.read.all'),('JUDGE','reports.review')
 ON CONFLICT DO NOTHING;
CREATE INDEX game_user_roles_by_role ON game_user_roles(role_id,user_id);
CREATE INDEX game_audit_by_object ON game_audit(object_id,created_at DESC);
