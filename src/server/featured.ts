import { z } from "zod";
import type { PublicArticle } from "@/domain/content";
import { audit, loadAccount, requirePermission } from "./accounts";
import { publicPredicate } from "./articles";
import { db, rows, sql, transaction, type Executor } from "./db";
import { RequestError } from "./http";

const schema = z.strictObject({
  version: z.number().int().nonnegative(),
  ids: z
    .array(z.string().min(1).max(100))
    .max(3)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Статьи не должны повторяться",
    ),
});
export async function readFeatured(ex: Executor = db) {
  const [row] = await rows<{ version: number; article_ids: string }>(
    ex,
    sql`SELECT version,article_ids FROM home_featured WHERE id=1`,
  );
  return { version: row.version, ids: JSON.parse(row.article_ids) as string[] };
}

export function selectFeatured<
  T extends Pick<PublicArticle, "public_id" | "status" | "access">,
>(articles: T[], ids: string[]) {
  const available = articles.filter(
    (a) => a.status === "Published" && a.access === "Public",
  );
  const byId = new Map(available.map((a) => [a.public_id, a]));
  const pins = ids.flatMap((id) => byId.get(id) ?? []);
  return {
    available,
    pins,
    featured: [
      ...pins,
      ...available.filter((a) => !ids.includes(a.public_id)),
    ].slice(0, 3),
  };
}

export async function saveFeatured(userId: string, input: unknown) {
  const { version, ids } = schema.parse(input);
  return transaction(async (tx) => {
    const account = await loadAccount(userId, tx);
    requirePermission(account, "wiki.article.publish");
    const current = await readFeatured(tx);
    if (current.version !== version)
      throw new RequestError(409, "Подборку уже изменили. Обновите страницу.");
    const encoded = JSON.stringify(ids);
    const [check] = await rows<{ total: number }>(
      tx,
      sql`SELECT count(*) AS total FROM articles WHERE ${publicPredicate} AND public_id IN (SELECT value FROM json_each(${encoded}))`,
    );
    if (check.total !== ids.length)
      throw new RequestError(
        400,
        "Выберите только общедоступные опубликованные статьи.",
      );
    if (encoded === JSON.stringify(current.ids)) return current;
    await tx.execute(
      sql`UPDATE home_featured SET article_ids=${encoded},version=version+1 WHERE id=1`,
    );
    await audit(tx, userId, "wiki.featured", "home", {
      ids,
      version: version + 1,
    });
    return { ids, version: version + 1 };
  });
}
