import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { expect, it } from "vitest";
import {
  auditIndex,
  auditSchemaVersion,
  ensureAuditSchema,
} from "@/server/migrations/audit";
import { ensureRbacSchema, rbacMigration } from "@/server/migrations/rbac";

it("installs the bundled Worker migration once over an existing Turso database", async () => {
  const client = createClient({ url: "file::memory:" });
  try {
    await client.execute("CREATE TABLE migrations(name TEXT PRIMARY KEY)");
    await expect(ensureRbacSchema(client)).rejects.toThrow("Turso baseline");
    for (const name of [
      "001_initial.sql",
      "002_game_role_defaults.sql",
      "003_wiki_search.sql",
      "004_neon_import.sql",
    ]) {
      await client.executeMultiple(
        await readFile("migrations/" + name, "utf8"),
      );
      await client.execute({
        sql: "INSERT INTO migrations(name) VALUES(?)",
        args: [name],
      });
    }
    await client.execute(
      "INSERT INTO users (id,name,login,password_hash) VALUES ('test-id','Тест','test-login','existing-hash')",
    );
    await client.execute(
      "INSERT INTO game_user_roles VALUES ('test-id','PLAYER')",
    );
    await ensureRbacSchema(client);
    await ensureRbacSchema(client);
    expect(
      (await readFile("migrations/" + auditSchemaVersion, "utf8")).trim(),
    ).toBe(auditIndex);
    await client.execute(
      "INSERT INTO game_audit (id,actor_id,action,object_id,changes) VALUES ('old','test-id','state.create','state-id','{}')",
    );
    await ensureAuditSchema(client);
    await ensureAuditSchema(client);
    expect(
      (
        await client.execute(
          "SELECT id FROM game_audit WHERE actor_id='test-id'",
        )
      ).rows,
    ).toEqual([expect.objectContaining({ id: "old" })]);
    expect(
      (
        await client.execute(
          "EXPLAIN QUERY PLAN SELECT id FROM game_audit WHERE actor_id='test-id' ORDER BY created_at DESC,id",
        )
      ).rows.some((row) => String(row.detail).includes("game_audit_by_actor")),
    ).toBe(true);
    const users = await client.execute(
      "SELECT id,password_hash,suspended,session_epoch FROM users",
    );
    expect(users.rows).toEqual([
      expect.objectContaining({
        id: "test-id",
        password_hash: "existing-hash",
        suspended: 0,
        session_epoch: 0,
      }),
    ]);
    const marker = await client.execute({
      sql: "SELECT 1 FROM migrations WHERE name=?",
      args: [rbacMigration.name],
    });
    expect(marker.rows).toHaveLength(1);
    expect(
      (await client.execute("PRAGMA foreign_key_check")).rows,
    ).toHaveLength(0);
  } finally {
    client.close();
  }
});
