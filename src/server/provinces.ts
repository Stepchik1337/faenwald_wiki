import { z } from "zod";
import { bindMap, ensureMap, mapVersion as version } from "./migrations/map";
import type { Province, Labels } from "@/domain/provinces";
import { audit, loadAccount, requirePermission } from "./accounts";
import { articleUrl, publicPredicate } from "./articles";
import { db, rows, sql, transaction, type Executor } from "./db";
import { RequestError } from "./http";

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
export async function importProvinces(user: string) {
  await ensureMap();
  return transaction(async (tx) => {
    await authorize(tx, user);
    const result = await bindMap(tx);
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
export async function registry(user: string, query: string) {
  await ensureMap();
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

export async function saveProvince(user: string, input: unknown) {
  await ensureMap();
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
  await ensureMap();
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
