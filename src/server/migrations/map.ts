import source from "../../../docs/map-geometry/v2/provinces/index.json";
import { db, rows, sql, transaction, type Executor } from "../db";
import { RequestError } from "../http";
export const mapVersion = source.surfaceVersion;
export const releases = [
  {
    name: "018_provinces.sql",
    ddl: `CREATE TABLE province (
  id INTEGER PRIMARY KEY CHECK(id > 0),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  aliases TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(aliases) AND json_type(aliases)='array'),
  kind TEXT NOT NULL CHECK(kind IN ('land','island','archipelago')),
  article_id TEXT REFERENCES articles(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
);
--> statement-breakpoint
CREATE TRIGGER province_identity BEFORE UPDATE ON province
WHEN NEW.id <> OLD.id
BEGIN SELECT RAISE(ABORT,'immutable province id'); END;
--> statement-breakpoint
CREATE TRIGGER province_keep BEFORE DELETE ON province
BEGIN SELECT RAISE(ABORT,'archive province instead'); END;
--> statement-breakpoint
CREATE TABLE province_geometry (
  map_version INTEGER NOT NULL CHECK(map_version > 0),
  province_id INTEGER NOT NULL REFERENCES province(id) ON DELETE RESTRICT,
  geometry TEXT NOT NULL CHECK(json_valid(geometry)),
  PRIMARY KEY(map_version, province_id)
);
`,
  },
];

export async function bindMap(tx: Executor) {
  const batch = Object.entries(source.provinces).map(([key, g]) => {
    const id = Number(key);
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      !g.land.length ||
      !g.parts.includes(id)
    )
      throw new Error("Invalid MAP-01 manifest");
    return {
      id,
      kind:
        g.land.length > 1
          ? "archipelago"
          : g.parts.length > 1
            ? "island"
            : "land",
      geometry: JSON.stringify(g),
    };
  });
  const payload = JSON.stringify(batch);
  const created = await tx.execute(sql`INSERT INTO province(id,name,kind)
 SELECT value->>'id','Провинция '||(value->>'id'),value->>'kind' FROM json_each(${payload})
 WHERE true ON CONFLICT(id) DO NOTHING`);
  const bound =
    await tx.execute(sql`INSERT INTO province_geometry(map_version,province_id,geometry)
 SELECT ${mapVersion},value->>'id',value->>'geometry' FROM json_each(${payload})
 WHERE true ON CONFLICT(map_version,province_id) DO NOTHING`);
  const [check] = await rows<{ matched: number }>(
    tx,
    sql`SELECT count(*) matched FROM province_geometry g
 JOIN json_each(${payload}) b ON g.province_id=b.value->>'id' AND g.geometry=b.value->>'geometry'
 WHERE g.map_version=${mapVersion}`,
  );
  if (check.matched !== batch.length)
    throw new RequestError(
      409,
      "Геометрия изменилась. Нужна новая версия карты.",
    );
  const result = { created: created.rowsAffected, bound: bound.rowsAffected };

  return result;
}

// Only map routes need these tables. Run the initial import and DDL in
// one transaction, rechecking markers under the same write lock.
export async function ensureMap() {
  const current = releases.at(-1)!.name;
  if (
    (await rows(db, sql`SELECT 1 FROM migrations WHERE name=${current}`)).length
  )
    return;
  await transaction(async (tx) => {
    for (const { name, ddl } of releases) {
      if (
        (await rows(tx, sql`SELECT 1 FROM migrations WHERE name=${name}`))
          .length
      )
        continue;
      for (const statement of ddl.split("--> statement-breakpoint")) {
        await tx.execute(sql.raw(statement.trim()));
      }
      if (name === "018_provinces.sql") await bindMap(tx);
      await tx.execute(sql`INSERT INTO migrations(name) VALUES(${name})`);
    }
  });
}
