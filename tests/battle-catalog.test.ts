import { it, expect } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";
import { standard } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
import { defaults } from "@/domain/battle-rules";
process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql } = await import("@/server/db");
const { catalog, writeCatalog } = await import("@/server/battle-catalog");
it("Карты и сценарии: доступ, конфликт, снимки, архив", async () => {
  await migrateTurso();
  for (const id of ["admin", "alice", "boris"]) {
    await db.execute(
      sql`INSERT INTO users(id,login,name,password_hash) VALUES(${id},${id},${id},'none')`,
    );
    await db.execute(
      sql`INSERT INTO game_user_roles(user_id,role_id) VALUES(${id},${id === "admin" ? "SUPERADMIN" : "PLAYER"})`,
    );
  }
  const field = {
    name: "Долина",
    cells: standard,
    marks: { "0,0": { kind: "red", text: "" } },
  };
  const save = { revision: 0, kind: "field", action: "save", payload: field };
  const get = (u: string | null, q = "") =>
    catalog(u, new URLSearchParams(q)).then((r) => r.items);
  const { id } = await writeCatalog("alice", save);
  expect(await get("boris", "id=" + id)).toHaveLength(0);
  expect(await get("admin", "id=" + id)).toHaveLength(0);
  await expect(
    writeCatalog("boris", { ...save, id, revision: 1 }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    writeCatalog("alice", { ...save, action: "publish", official: true }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    writeCatalog("alice", {
      ...save,
      payload: { ...field, marks: { "90,90": { kind: "red", text: "" } } },
    }),
  ).rejects.toMatchObject({ status: 400 });
  const edits = await Promise.allSettled(
    [1, 2].map(() => writeCatalog("alice", { ...save, id, revision: 1 })),
  );
  expect(edits.filter((e) => e.status === "fulfilled")).toHaveLength(1);
  expect(await get("alice", "id=" + id)).toHaveLength(2);
  const pub = await writeCatalog("admin", {
    ...save,
    action: "publish",
    official: true,
  });
  await writeCatalog("admin", {
    ...save,
    id: pub.id,
    revision: 1,
    payload: { ...field, name: "Секрет" },
  });
  expect((await get(null))[0].payload.name).toBe("Долина");
  expect(await get(null, "search=Секрет")).toHaveLength(0);
  const sc = {
    ...save,
    kind: "scenario",
    action: "publish",
    official: true,
    payload: {
      name: "Бой",
      description: "",
      type: "fixed",
      fieldId: pub.id,
      fieldVersion: 1,
      units: ["blue", "red"].map((side, i) => ({
        side,
        cell: i + ",0",
        troop: defaults.troops.find((t) => t.cost !== null)!.id,
        facing: 0,
      })),
    },
  };
  await expect(
    writeCatalog("admin", {
      ...sc,
      payload: { ...sc.payload, fieldVersion: 2 },
    }),
  ).rejects.toMatchObject({ status: 404 });
  await writeCatalog("admin", sc);
  await writeCatalog("admin", {
    ...save,
    id: pub.id,
    revision: 2,
    action: "archive",
  });
  expect(await get(null)).toHaveLength(0);
  expect((await get(null, "kind=scenario"))[0].payload.field).toEqual(field);
  expect(await get("admin", "scope=archive")).toHaveLength(1);
  await writeCatalog("admin", {
    ...save,
    id: pub.id,
    revision: 3,
    action: "restore",
  });
  expect(await get(null)).toHaveLength(0);
});
