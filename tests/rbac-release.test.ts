import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { expect, it } from "vitest";
import { ensureRbacSchema, rbacMigration } from "@/server/migrations/rbac";

it("installs the bundled Worker migration once over an existing Turso database", async () => {
  const client = createClient({ url: "file::memory:" });
  try {
    await client.execute("CREATE TABLE migrations(name TEXT PRIMARY KEY)");
    await expect(ensureRbacSchema(client)).rejects.toThrow("Turso baseline");
    for (const name of ["001_initial.sql","002_game_role_defaults.sql","003_wiki_search.sql","004_neon_import.sql"]) {
      await client.executeMultiple(await readFile("migrations/" + name, "utf8"));
      await client.execute({ sql:"INSERT INTO migrations(name) VALUES(?)", args:[name] });
    }
    await client.execute("INSERT INTO users (id,name,login,password_hash) VALUES ('test-id','Тест','test-login','existing-hash')");
    await client.execute("INSERT INTO game_user_roles VALUES ('test-id','PLAYER')");
    await ensureRbacSchema(client);
    await ensureRbacSchema(client);
    const users = await client.execute("SELECT id,password_hash,suspended,session_epoch FROM users");
    expect(users.rows).toEqual([expect.objectContaining({id:"test-id",password_hash:"existing-hash",suspended:0,session_epoch:0})]);
    const marker = await client.execute({sql:"SELECT 1 FROM migrations WHERE name=?",args:[rbacMigration.name]});
    expect(marker.rows).toHaveLength(1);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toHaveLength(0);
  } finally { client.close(); }
});
