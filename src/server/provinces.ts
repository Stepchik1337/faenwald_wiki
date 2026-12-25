import { z } from "zod";
import source from "../../docs/map-geometry/v2/provinces/index.json";
import type { Province, Labels } from "@/domain/provinces";
import { audit, loadAccount, requirePermission } from "./accounts";
import { articleUrl, publicPredicate } from "./articles";
import { db, rows, sql, transaction, type Executor } from "./db";
import { RequestError } from "./http";

const version = source.surfaceVersion;
const label = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\p{Cc}]+$/u);
const edit = z.strictObject({
  id: z.number().int().positive(),
  version: z.number().int().positive(),
  name: label,
  aliases: z.array(label).max(20),
  kind: z.enum(["land", "island", "archipelago"]),
  article: z.string().trim().min(1).max(100).nullable(),
  archived: z.boolean(),
});
async function authorize(tx: Executor, user: string) {
  requirePermission(await loadAccount(user, tx), "map.province.edit");
}

// The measured paths live once in the versioned static layer. Bind their
// stable keys, source surfaces, label coordinates and topology to a version.
export function importProvinces(user: string) {
  return transaction(async (tx) => {
    await authorize(tx, user);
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
 SELECT ${version},value->>'id',value->>'geometry' FROM json_each(${payload})
 WHERE true ON CONFLICT(map_version,province_id) DO NOTHING`);
    const [check] = await rows<{ matched: number }>(
      tx,
      sql`SELECT count(*) matched FROM province_geometry g
 JOIN json_each(${payload}) b ON g.province_id=b.value->>'id' AND g.geometry=b.value->>'geometry'
 WHERE g.map_version=${version}`,
    );
    if (check.matched !== batch.length)
      throw new RequestError(
        409,
        "Геометрия изменилась. Нужна новая версия карты.",
      );
    const result = { created: created.rowsAffected, bound: bound.rowsAffected };
    if (result.created || result.bound)
      await audit(tx, user, "province.import", String(version), result);
    return result;
  });
}

type Raw = Omit<Province, "aliases" | "archived"> & {
  aliases: string;
  archived: number;
};
const fields = sql`p.id,p.name,p.aliases,p.kind,p.version,p.archived,a.public_id article FROM province p LEFT JOIN articles a ON a.id=p.article_id`;
function decode(r: Raw): Province {
  return { ...r, aliases: JSON.parse(r.aliases), archived: !!r.archived };
}
export function registry(user: string, query: string) {
  return transaction(async (tx) => {
    await authorize(tx, user);
    const term = query.trim().toLowerCase();
    const all = (await rows<Raw>(tx, sql`SELECT ${fields} ORDER BY p.id`)).map(
      decode,
    );
    return all.filter(
      (r) =>
        !term ||
        (/^[0-9]+$/.test(term)
          ? String(r.id) === term
          : [r.name, ...r.aliases].some((n) => n.toLowerCase().includes(term))),
    );
  }, "read");
}

export function saveProvince(user: string, input: unknown) {
  return transaction(async (tx) => {
    await authorize(tx, user);
    const data = edit.parse(input);
    const names = [data.name, ...data.aliases].map((n) => n.toLowerCase());
    if (new Set(names).size !== names.length)
      throw new RequestError(400, "Названия должны различаться.");
    const [row] = await rows<Raw>(
      tx,
      sql`SELECT ${fields} WHERE p.id=${data.id}`,
    );
    if (!row) throw new RequestError(404, "Провинция не найдена");
    const before = decode(row);
    const conflict = new RequestError(
      409,
      "Карточку уже изменили. Обновите страницу.",
    );
    if (before.version !== data.version) throw conflict;
    let articleId: string | null = null;
    if (data.article) {
      const [a] = await rows<{ id: string }>(
        tx,
        sql`SELECT id FROM articles WHERE public_id=${data.article} AND ${publicPredicate} AND published IS NOT NULL`,
      );
      if (!a)
        throw new RequestError(
          400,
          "Укажите ID опубликованной общедоступной статьи.",
        );
      articleId = a.id;
    }
    const result = await tx.execute(
      sql`UPDATE province SET name=${data.name},aliases=${JSON.stringify(data.aliases)},kind=${data.kind},article_id=${articleId},archived=${Number(data.archived)},version=version+1 WHERE id=${data.id} AND version=${data.version}`,
    );
    if (result.rowsAffected !== 1) throw conflict;
    const after = { ...data, version: data.version + 1 };
    await audit(tx, user, "province.edit", String(data.id), { before, after });
    return after;
  });
}

export async function mapLabels(): Promise<Labels> {
  const records = await rows<{
    id: number;
    name: string;
    kind: Province["kind"];
    public_id: string | null;
    slug: string | null;
  }>(
    db,
    sql`
 SELECT p.id,p.name,p.kind,a.public_id,a.slug FROM province_geometry g JOIN province p ON p.id=g.province_id
 LEFT JOIN (SELECT id,public_id,published->>'slug' slug FROM articles WHERE ${publicPredicate} AND published IS NOT NULL) a ON a.id=p.article_id
 WHERE g.map_version=${version} AND p.archived=0`,
  );
  return Object.fromEntries(
    records.map(({ id, name, kind, public_id, slug }) => [
      id,
      {
        name,
        kind,
        href:
          public_id && slug
            ? articleUrl({ public_id, content: { slug } })
            : null,
      },
    ]),
  );
}
