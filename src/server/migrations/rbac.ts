import type { Client } from "@libsql/client";

export const rbacMigration = {
  name: "005_rbac_controls.sql",
  statements: [
  "ALTER TABLE users ADD COLUMN suspended integer NOT NULL DEFAULT 0 CHECK(suspended IN (0,1))",
  "ALTER TABLE users ADD COLUMN session_epoch integer NOT NULL DEFAULT 0 CHECK(session_epoch >= 0)",
  "ALTER TABLE game_roles ADD COLUMN description text NOT NULL DEFAULT ''",
  "ALTER TABLE game_roles ADD COLUMN system integer NOT NULL DEFAULT 1 CHECK(system IN (0,1))",
  "CREATE TABLE game_user_permissions (\n  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  permission_id text NOT NULL REFERENCES game_permissions(id) ON DELETE RESTRICT,\n  scope text NOT NULL DEFAULT 'GLOBAL',\n  scope_id text NOT NULL DEFAULT '',\n  CHECK ((scope='GLOBAL' AND scope_id='') OR (scope='STATE' AND scope_id<>'')),\n  PRIMARY KEY(user_id,permission_id,scope,scope_id)\n)",
  "INSERT INTO game_permissions VALUES\n ('users.read'),('users.suspend'),('users.reactivate'),('roles.read'),('roles.create'),('roles.edit'),('roles.delete'),('roles.revoke'),\n ('permissions.read'),('permissions.grant'),('permissions.revoke'),('reports.read.own'),('reports.read.all'),('reports.submit'),('reports.review'),\n ('reports.correct'),('map.province.edit'),('map.ownership.edit'),('map.army.manage.own'),('map.army.manage.all'),('map.army.read.restricted'),('turns.manage')\n ON CONFLICT DO NOTHING",
  "INSERT INTO game_role_permissions\n SELECT 'SUPERADMIN', id FROM game_permissions WHERE true ON CONFLICT DO NOTHING",
  "INSERT INTO game_role_permissions VALUES\n ('ADMIN','users.read'),('ADMIN','users.suspend'),('ADMIN','users.reactivate'),('ADMIN','roles.read'),('ADMIN','roles.revoke'),('ADMIN','reports.read.all'),('ADMIN','reports.review'),\n ('PLAYER','reports.read.own'),('PLAYER','reports.submit'),('JUDGE','reports.read.all'),('JUDGE','reports.review')\n ON CONFLICT DO NOTHING",
  "CREATE INDEX game_user_roles_by_role ON game_user_roles(role_id,user_id)",
  "CREATE INDEX game_audit_by_object ON game_audit(object_id,created_at DESC)"
],
};

export async function ensureRbacSchema(client: Client) {
  const marker = {
    sql: "SELECT 1 FROM migrations WHERE name=?",
    args: [rbacMigration.name],
  };
  if ((await client.execute(marker)).rows.length) return;
  const tx = await client.transaction("write");
  try {
    if (!(await tx.execute(marker)).rows.length) {
      const base = await tx.execute("SELECT 1 FROM migrations WHERE name='004_neon_import.sql'");
      if (!base.rows.length) throw new Error("The Turso baseline must be installed before F-03");
      for (const statement of rbacMigration.statements) await tx.execute(statement);
      await tx.execute({ sql: "INSERT INTO migrations(name) VALUES(?)", args: [rbacMigration.name] });
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  } finally {
    tx.close();
  }
}
