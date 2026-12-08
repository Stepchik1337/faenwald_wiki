import "dotenv/config";
import { readFile, readdir } from "node:fs/promises";
import { db, rows, sql, transaction } from "../src/server/db";
await db.execute(
  sql`CREATE TABLE IF NOT EXISTS migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())`,
);
for (const name of (await readdir("migrations"))
  .filter((n) => n.endsWith(".sql"))
  .sort()) {
  if (
    (await rows(db, sql`SELECT name FROM migrations WHERE name=${name}`)).length
  )
    continue;
  const source = await readFile(`migrations/${name}`, "utf8");
  await transaction(async (tx) => {
    for (const statement of source
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean))
      await tx.execute(sql.raw(statement));
    await tx.execute(sql`INSERT INTO migrations(name) VALUES(${name})`);
  });
  console.log(`Applied ${name}`);
}
if (process.env.DATABASE_ENGINE !== "pglite") {
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS articles_trgm ON articles USING gin(search_text gin_trgm_ops)`,
  );
}
process.exit(0);
