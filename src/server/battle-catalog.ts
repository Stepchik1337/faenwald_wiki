import { randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction, rows, sql, type Executor } from "./db";
import { loadAccount } from "./accounts";
import { RequestError } from "./http";
import {
  validField,
  type Field,
  standardBoard,
} from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
import { capacities } from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
import { publishedRules } from "./battle-rules";
import { defaults } from "@/domain/battle-rules";
type Meta = {
  id: string;
  owner: string;
  head: number;
  published: number | null;
  official: number;
  archived: number;
  kind: string;
};
const deny = (): never => {
  throw new RequestError(404, "Запись недоступна");
};
async function rights(tx: Executor, id: string) {
  const actor = await loadAccount(id, tx);
  if (!actor || actor.suspended) throw new RequestError(403, "Доступ закрыт");
  return actor.roles.includes("SUPERADMIN");
}
const kind = z.enum(["field", "scenario"]);
const request = z
  .object({
    kind,
    id: z.string().uuid().optional(),
    revision: z.number().int().min(0),
    action: z.enum(["save", "publish", "archive", "restore"]),
    payload: z.unknown().optional(),
    official: z.boolean().optional(),
    expectedEdition: z.number().int().nullable().optional(),
  })
  .strict();
const scenario = z
  .object({
    name: z.string().trim().min(1).max(64),
    description: z.string().max(1200),
    type: z.enum(["lesson", "fixed", "muster", "test", "lab"]),
    fieldId: z.string().uuid(),
    fieldVersion: z.number().int().positive(),
    units: z
      .array(
        z
          .object({
            side: z.enum(["red", "blue"]),
            troop: z.string().max(96),
            cell: z.string().max(12),
            facing: z.number().int().min(0).max(300).multipleOf(60),
          })
          .strict(),
      )
      .max(160),
  })
  .strict();
async function prepare(
  tx: Executor,
  uid: string,
  admin: boolean,
  k: string,
  data: unknown,
  publicItem: boolean,
) {
  if (k === "field") {
    const f = data as Field;
    if (!validField(f)) throw new RequestError(400, "Проверьте поле");
    return f;
  }
  const s = scenario.parse(data);
  const [row] = await rows<{ payload: string }>(
    tx,
    sql`SELECT v.payload FROM battle_catalog c JOIN battle_versions v ON v.item=c.id WHERE c.id=${s.fieldId} AND v.version=${s.fieldVersion} AND c.kind='field' AND c.archived=0 AND (c.published=v.version OR (${publicItem ? 0 : 1}=1 AND ((c.official=0 AND c.owner=${uid}) OR (c.official=1 AND ${+admin}=1))))`,
  );
  if (!row) return deny();
  const field: Field = JSON.parse(row.payload);
  const edition = await publishedRules(tx);
  const rules = edition?.rules ?? defaults;
  const cells = new Map(
    [...standardBoard, ...(field.extra ?? [])].map((k, i) => [k, i]),
  );
  if (publicItem && s.type === "muster" && capacities(field, rules).includes(0))
    throw new RequestError(400, "Нужны проходимые зоны сбора для обеих сторон");
  const cost = { red: 0, blue: 0 };
  for (const u of s.units) {
    const t = rules.troops.find((v) => v.id === u.troop);
    const land = field.cells[cells.get(u.cell) ?? -1];
    if (
      !t ||
      t.cost === null ||
      !cells.delete(u.cell) ||
      !rules.terrain[land === "water" && rules.winter ? "plain" : land].pass
    )
      throw new RequestError(400, "Проверьте типы и позиции отрядов");
    cost[u.side] += t.cost;
  }
  if (
    s.type === "muster"
      ? s.units.length
      : !["red", "blue"].every((side) => s.units.some((u) => u.side === side))
  )
    throw new RequestError(400, "Укажите обе армии или оставьте сбор пустым");
  return {
    ...s,
    field,
    edition: edition
      ? {
          id: edition.id,
          hash: edition.hash,
          algorithm: edition.rules.algorithm,
        }
      : null,
    cost,
  };
}
export function writeCatalog(uid: string, body: unknown) {
  const b = request.parse(body);
  return transaction(async (tx) => {
    const admin = await rights(tx, uid);
    const id = b.id ?? randomUUID();
    const [m] = await rows<Meta>(
      tx,
      sql`SELECT * FROM battle_catalog WHERE id=${id}`,
    );
    if (
      b.id &&
      (!m || m.kind !== b.kind || (m.official ? !admin : m.owner !== uid))
    )
      return deny();
    if ((m?.head ?? 0) !== b.revision)
      throw new RequestError(409, "Версия изменилась. Откройте каталог заново");
    const official = m ? !!m.official : !!b.official;
    if (
      (official && !admin) ||
      (b.action === "publish" && (!admin || !official))
    )
      throw new RequestError(
        403,
        "Публиковать можно только служебные записи Ординария",
      );
    const version = b.revision + 1;
    const archive = b.action === "archive",
      restore = b.action === "restore";
    if (((archive || restore) && !m) || !!m?.archived !== restore)
      throw new RequestError(409, "Проверьте состояние архива");
    if (!m)
      await tx.execute(
        sql`INSERT INTO battle_catalog(id,owner,kind,head,official) VALUES(${id},${uid},${b.kind},0,${+official})`,
      );
    if (archive || restore) {
      await tx.execute(
        sql`INSERT INTO battle_versions(item,version,author,title,payload) SELECT item,${version},${uid},title,payload FROM battle_versions WHERE item=${id} AND version=${b.revision}`,
      );
    } else {
      const data = await prepare(
        tx,
        uid,
        admin,
        b.kind,
        b.payload,
        b.action === "publish",
      );
      if (
        "edition" in data &&
        b.expectedEdition !== undefined &&
        (data.edition?.id ?? null) !== b.expectedEdition
      )
        throw new RequestError(409, "Устав изменился. Откройте каталог заново");
      await tx.execute(
        sql`INSERT INTO battle_versions(item,version,author,title,payload) VALUES(${id},${version},${uid},${data.name},${JSON.stringify(data)})`,
      );
    }
    const pub = archive
      ? null
      : b.action === "publish"
        ? version
        : (m?.published ?? null);
    await tx.execute(
      sql`UPDATE battle_catalog SET head=${version},published=${pub},archived=${+archive},updated=CURRENT_TIMESTAMP WHERE id=${id} AND head=${b.revision}`,
    );
    return { id, version };
  });
}
export function catalog(uid: string | null, q: URLSearchParams) {
  const k = kind.parse(q.get("kind") ?? "field"),
    id = q.get("id"),
    offset = z.coerce
      .number()
      .int()
      .min(0)
      .parse(q.get("offset") ?? 0);
  return transaction(async (tx) => {
    const admin = uid ? await rights(tx, uid) : false;
    const personal = sql`((c.owner=${uid} AND c.official=0) OR (c.official=1 AND ${+admin}=1))`;
    const pub = q.get("scope") === "public" || !uid;
    const filter = pub
      ? sql`c.published IS NOT NULL AND c.archived=0`
      : sql`${personal} AND c.archived=${q.get("scope") === "archive" ? 1 : 0}`;
    const version = pub
      ? sql`v.version=c.published`
      : id
        ? sql`1=1`
        : sql`v.version=c.head`;
    const result = await rows<{ payload: string }>(
      tx,
      sql`SELECT c.id,c.official,(SELECT login FROM users WHERE id=v.author) AS author,v.title,v.version,v.created,v.payload,v.version=c.published AS live FROM battle_catalog c JOIN battle_versions v ON v.item=c.id WHERE c.kind=${k} AND ${filter} AND ${version} AND (${id} IS NULL OR c.id=${id}) AND instr(v.title,${q.get("search") ?? ""})>0 ORDER BY ${q.get("sort") === "name" ? sql`v.title,` : sql``} v.created DESC,c.id,v.version DESC LIMIT 13 OFFSET ${offset}`,
    );
    return {
      admin,
      more: result.length > 12,
      items: result
        .slice(0, 12)
        .map((r) => ({ ...r, payload: JSON.parse(r.payload) })),
    };
  }, "read");
}
