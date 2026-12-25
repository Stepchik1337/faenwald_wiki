import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, rows, sql } = await import("@/server/db");
const { ensureMap, releases } = await import("@/server/migrations/map");
it("applies map schema and versioned inventory once on a pre-map database", async () => {
  for (const { name, ddl } of releases)
    expect(ddl).toBe(readFileSync("migrations/" + name, "utf8"));
  await db.execute(sql`CREATE TABLE migrations(name TEXT PRIMARY KEY)`);
  await db.execute(sql`CREATE TABLE articles(id TEXT PRIMARY KEY)`);
  await Promise.all([ensureMap(), ensureMap()]);
  await db.execute(sql`UPDATE province SET name='Тест' WHERE id=266`);
  await ensureMap();
  expect(await rows(db, sql`SELECT count(*) n FROM province_geometry`)).toEqual(
    [{ n: 411 }],
  );
  expect(await rows(db, sql`SELECT name FROM province WHERE id=266`)).toEqual([
    { name: "Тест" },
  ]);
});
