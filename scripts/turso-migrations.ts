import { readFile, readdir } from "node:fs/promises";
import { rbacMigration } from "../src/server/migrations/rbac";
import { db, now, rows, sql, transaction } from "../src/server/db";

export async function migrateTurso(onApplied = (_name: string) => {}) {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS migrations(
    name text NOT NULL PRIMARY KEY, applied_at text NOT NULL DEFAULT (${now})
  )`);
  const files = (await readdir("migrations")).filter((file) => /^\d+_.+\.sql$/.test(file));
  for (const name of [...files, rbacMigration.name].sort()) {
    const statements = name === rbacMigration.name ? rbacMigration.statements :
      (await readFile(`migrations/${name}`, "utf8")).split("--> statement-breakpoint");
    const applied = await transaction(async (tx) => {
      if (
        (await rows(tx, sql`SELECT name FROM migrations WHERE name=${name}`))
          .length
      )
        return false;
      for (const statement of statements.map((part) => part.trim())) {
        if (statement) await tx.execute(sql.raw(statement));
      }
      await tx.execute(sql`INSERT INTO migrations(name) VALUES(${name})`);
      return true;
    });
    if (applied) onApplied(name);
  }
}
