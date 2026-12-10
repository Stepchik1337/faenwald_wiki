import { audit } from "./accounts";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction, rows, sql } from "./db";
import { categories, refreshSearchIndex } from "./articles";
import { spaces } from "@/domain/content";
export async function saveCategory(input: unknown, actorId?: string) {
  const c = z
    .object({
      id: z.uuid().optional(),
      name: z.string().trim().min(1).max(100),
      space: z.enum(spaces),
      parentId: z.uuid().nullable(),
    })
    .parse(input);
  return transaction(async (tx) => {
    await tx.execute(
      sql`LOCK TABLE articles,categories IN SHARE ROW EXCLUSIVE MODE`,
    );
    const all = await categories(tx);
    let current = c.parentId;
    const seen = new Set([c.id]);
    while (current) {
      if (seen.has(current)) throw new Error("Циклическая категория");
      seen.add(current);
      const parent = all.find((p) => p.id === current);
      if (!parent || parent.space !== c.space)
        throw new Error("Недопустимый родитель");
      current = parent.parent_id;
    }
    const id = c.id ?? randomUUID();
    if (c.id) {
      const old = all.find((v) => v.id === c.id);
      if (!old) throw new Error("Категория не найдена");
      if (old.space !== c.space)
        throw new Error(
          "Перенос между пространствами запрещён; создайте новую категорию",
        );
      await tx.execute(
        sql`UPDATE categories SET name=${c.name},parent_id=${c.parentId} WHERE id=${c.id}`,
      );
    } else
      await tx.execute(
        sql`INSERT INTO categories(id,name,space,parent_id) VALUES(${id},${c.name},${c.space},${c.parentId})`,
      );
    await refreshSearchIndex(tx);
    if (actorId)
      await audit(tx, actorId, "wiki.category.save", id, {
        name: c.name,
        parentId: c.parentId,
        space: c.space,
      });
  });
}
export async function deleteCategory(id: string, actorId?: string) {
  z.uuid().parse(id);
  return transaction(async (tx) => {
    await tx.execute(
      sql`LOCK TABLE articles,categories IN SHARE ROW EXCLUSIVE MODE`,
    );
    const used = await rows(
      tx,
      sql`SELECT id FROM articles WHERE draft->>'categoryId'=${id} OR published->>'categoryId'=${id} UNION ALL SELECT id FROM categories WHERE parent_id=${id}`,
    );
    if (used.length) throw new Error("Категория занята");
    const deleted = await rows(
      tx,
      sql`DELETE FROM categories WHERE id=${id} RETURNING name,space`,
    );
    if (actorId && deleted.length)
      await audit(
        tx,
        actorId,
        "wiki.category.delete",
        id,
        deleted[0] as object,
      );
  });
}
export async function saveTag(name: string, id?: string, actorId?: string) {
  z.string().trim().min(1).max(100).parse(name);
  if (id) z.uuid().parse(id);
  return transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE articles,tags IN SHARE ROW EXCLUSIVE MODE`);
    const key = id ?? randomUUID();
    if (id) await tx.execute(sql`UPDATE tags SET name=${name} WHERE id=${id}`);
    else
      await tx.execute(sql`INSERT INTO tags(id,name) VALUES(${key},${name})`);
    await refreshSearchIndex(tx);
    if (actorId) await audit(tx, actorId, "wiki.tag.save", key, { name });
  });
}
export async function mergeTag(from: string, to: string, actorId?: string) {
  z.uuid().parse(from);
  z.uuid().parse(to);
  if (from === to) throw new Error("Одинаковые теги");
  return transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE articles,tags IN SHARE ROW EXCLUSIVE MODE`);
    if (!(await rows(tx, sql`SELECT id FROM tags WHERE id=${to}`)).length)
      throw new Error("Тег не найден");
    const records = await rows<{
      id: string;
      draft: Record<string, unknown> & { tagIds: string[] };
      published: (Record<string, unknown> & { tagIds: string[] }) | null;
    }>(tx, sql`SELECT id,draft,published FROM articles`);
    for (const a of records) {
      const update = (c: typeof a.draft) => ({
        ...c,
        tagIds: [...new Set(c.tagIds.map((id) => (id === from ? to : id)))],
      });
      await tx.execute(
        sql`UPDATE articles SET draft=${JSON.stringify(update(a.draft))}::jsonb,published=${a.published ? JSON.stringify(update(a.published)) : null}::jsonb,version=version+1 WHERE id=${a.id}`,
      );
    }
    await tx.execute(
      sql`INSERT INTO tag_redirects(old_id,target_id) VALUES(${from},${to}) ON CONFLICT(old_id) DO UPDATE SET target_id=${to}`,
    );
    await tx.execute(
      sql`UPDATE tag_redirects SET target_id=${to} WHERE target_id=${from}`,
    );
    await tx.execute(
      sql`INSERT INTO article_tags(article_id,tag_id) SELECT article_id,${to} FROM article_tags WHERE tag_id=${from} ON CONFLICT DO NOTHING`,
    );
    await tx.execute(sql`DELETE FROM article_tags WHERE tag_id=${from}`);
    await tx.execute(sql`DELETE FROM tags WHERE id=${from}`);
    await refreshSearchIndex(tx);
    if (actorId) await audit(tx, actorId, "wiki.tag.merge", from, { into: to });
  });
}
