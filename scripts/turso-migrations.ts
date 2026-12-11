import { readFile, readdir } from "node:fs/promises";
import { db, now, rows, sql, transaction } from "../src/server/db";

export async function migrateTurso(onApplied = (_name: string) => {}) {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS migrations(
    name text NOT NULL PRIMARY KEY, applied_at text NOT NULL DEFAULT (${now})
  )`);
  for (const name of (await readdir("migrations"))
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort()) {
    const source = await readFile(`migrations/${name}`, "utf8");
    const applied = await transaction(async (tx) => {
      if (
        (await rows(tx, sql`SELECT name FROM migrations WHERE name=${name}`))
          .length
      )
        return false;
      for (const statement of source
        .split("--> statement-breakpoint")
        .map((part) => part.trim())) {
        if (statement) await tx.execute(sql.raw(statement));
      }
      await tx.execute(sql`INSERT INTO migrations(name) VALUES(${name})`);
      return true;
    });
    if (applied) onApplied(name);
  }
}
