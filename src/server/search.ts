import { z } from "zod";
import { rows, sql, transaction } from "./db";
import { readPredicate, accessibleArticles } from "./articles";
import { normalize, spaces, types, type Actor } from "@/domain/content";
export const searchSchema = z.object({
  q: z.string().max(200).default(""),
  space: z.enum(spaces).optional(),
  category: z.uuid().optional(),
  tag: z.uuid().optional(),
  type: z.enum(types).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export async function search(input: unknown, actor?: Actor | null) {
  return transaction(async (tx) => {
    const p = searchSchema.parse(input),
      q = normalize(p.q);
    const where = sql`${readPredicate(actor)} ${p.space ? sql`AND published->>'space'=${p.space}` : sql``} ${p.category ? sql`AND published->>'categoryId'=${p.category}` : sql``} ${p.tag ? sql`AND published->'tagIds' @> ${JSON.stringify([p.tag])}::jsonb` : sql``} ${p.type ? sql`AND published->>'type'=${p.type}` : sql``}`;
    const fuzzy =
      process.env.DATABASE_ENGINE === "pglite"
        ? sql`false`
        : sql`similarity(search_text,${q})>0.08 OR word_similarity(${q},search_text)>0.35`;
    const found = await rows<{ public_id: string; total: string }>(
      tx,
      sql`SELECT public_id,count(*) OVER() AS total FROM articles WHERE ${where} AND (${q}='' OR search_vector @@ websearch_to_tsquery('russian',${q}) OR search_text LIKE ${"%" + q + "%"} OR ${fuzzy}) ORDER BY CASE WHEN lower(replace(published->>'title','ё','е'))=${q} THEN 0 WHEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(published->'aliases') AS alias WHERE lower(replace(alias,'ё','е'))=${q}) THEN 1 WHEN lower(published->>'title') LIKE ${"%" + q + "%"} THEN 2 WHEN (published->'metadata')::text ILIKE ${"%" + q + "%"} THEN 3 ELSE 4 END, ts_rank(search_vector,websearch_to_tsquery('russian',${q})) DESC, published->>'title' LIMIT 20 OFFSET ${(p.page - 1) * 20}`,
    );
    const all = await accessibleArticles(tx, actor);
    return {
      articles: found.map((f) => all.find((a) => a.public_id === f.public_id)!),
      total: Number(found[0]?.total || 0),
      page: p.page,
    };
  });
}
