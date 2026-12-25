import { beforeAll, expect, it } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";
import { readFileSync } from "node:fs";
import type { Catalog } from "@/app/map/Provinces";
process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("@/server/db");
const { importProvinces, registry, saveProvince, mapLabels } =
  await import("@/server/provinces");

beforeAll(async () => {
  await migrateTurso();
  await migrateTurso();
  await db.execute(
    sql`INSERT INTO users(id,login,name,password_hash) VALUES('editor','editor','Editor','unused'),('other','other','Other','unused')`,
  );
  await db.execute(
    sql`INSERT INTO game_user_roles VALUES('editor','SUPERADMIN'),('other','PLAYER')`,
  );
  await db.execute(
    sql`INSERT INTO articles(id,public_id,draft,published,status,author_id) VALUES('ref','FW-ART-000001','{}','{"slug":"first"}','Published','editor')`,
  );
  await importProvinces("editor");
}, 30000);
it("imports the 411 map keys once, excluding water and subordinate islands", async () => {
  const catalog: Catalog = JSON.parse(
    readFileSync("public/world-map/provinces-v2.json", "utf8"),
  );
  const keys = catalog.rows
    .filter((r) => r.land)
    .map((r) => r.id)
    .sort((a, b) => a - b);
  expect(keys).toHaveLength(411);
  expect((await registry("editor", "")).map((r) => r.id)).toEqual(keys);
  expect(await registry("editor", "420")).toHaveLength(0);
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
});
it("denies missing grants before reading or writing", async () => {
  for (const op of [
    () => registry("other", ""),
    () => importProvinces("other"),
    () => saveProvince("other", {}),
  ])
    await expect(op()).rejects.toMatchObject({ status: 403 });
});
it("keeps the ID, prior geometry and public link on rename and reimport", async () => {
  const [before] = await registry("editor", "266");
  const next = await saveProvince("editor", {
    ...before,
    name: "Тестовое имя",
    aliases: ["Ёлки"],
    article: "FW-ART-000001",
  });
  expect(next).toMatchObject({ id: 266, version: 2, kind: "archipelago" });
  expect(await importProvinces("editor")).toEqual({ created: 0, bound: 0 });
  expect(await registry("editor", "ёлк")).toEqual([next]);
  expect(await registry("editor", "ТЕСТОВОЕ")).toEqual([next]);
  expect((await mapLabels())[266]).toMatchObject({
    name: next.name,
    href: "/a/FW-ART-000001/first",
  });
  await db.execute(
    sql`UPDATE articles SET published='{"slug":"second"}' WHERE id='ref'`,
  );
  expect((await mapLabels())[266].href).toBe("/a/FW-ART-000001/second");
  await db.execute(sql`UPDATE articles SET access='Restricted' WHERE id='ref'`);
  expect((await mapLabels())[266].href).toBeNull();
  await expect(saveProvince("editor", next)).rejects.toMatchObject({
    status: 400,
  });
  expect(
    await rows(
      db,
      sql`SELECT changes FROM game_audit WHERE action='province.edit' AND object_id='266'`,
    ),
  ).toEqual([{ changes: { before, after: next } }]);
});
it("rejects stale writers and records just one edit", async () => {
  const [r] = await registry("editor", "98");
  const result = await Promise.allSettled(
    ["Первый", "Второй"].map((name) => saveProvince("editor", { ...r, name })),
  );
  expect(result.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(result.find((x) => x.status === "rejected")).toMatchObject({
    reason: { status: 409 },
  });
  expect(
    await rows(
      db,
      sql`SELECT id FROM game_audit WHERE action='province.edit' AND object_id='98'`,
    ),
  ).toHaveLength(1);
});
it("rejects invalid names, preserves archived identity and rolls back a failed audit", async () => {
  const [r] = await registry("editor", "1");
  await expect(saveProvince("editor", { ...r, name: "  " })).rejects.toThrow();
  await expect(
    saveProvince("editor", { ...r, aliases: ["Остров", "остров"] }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    db.execute(sql`UPDATE province SET id=9000 WHERE id=1`),
  ).rejects.toThrow();
  await expect(
    db.execute(sql`DELETE FROM province WHERE id=1`),
  ).rejects.toThrow();
  const saved = await saveProvince("editor", { ...r, archived: true });
  await importProvinces("editor");
  expect((await mapLabels())[1]).toBeUndefined();
  expect(await registry("editor", "1")).toEqual([saved]);
  await db.execute(
    sql`CREATE TRIGGER reject_log BEFORE INSERT ON game_audit WHEN NEW.object_id='1' BEGIN SELECT RAISE(ABORT,'test rollback'); END`,
  );
  await expect(
    saveProvince("editor", { ...saved, archived: false }),
  ).rejects.toThrow();
  expect(await registry("editor", "1")).toEqual([saved]);
});
it("cannot silently replace a geometry binding in v2", async () => {
  await db.execute(
    sql`UPDATE province_geometry SET geometry='{}' WHERE map_version=2 AND province_id=266`,
  );
  await expect(importProvinces("editor")).rejects.toMatchObject({
    status: 409,
  });
});
