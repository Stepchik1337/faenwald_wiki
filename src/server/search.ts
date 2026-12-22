import { z } from "zod";
import { rows, sql, transaction } from "./db";
import { readPredicate, accessibleArticles } from "./articles";
import {
  normalize,
  canons,
  spaces,
  types,
  type Actor,
  type Content,
} from "@/domain/content";
import { oneEditApart, searchStem, searchWords } from "./search-terms";

export const searchSchema = z.object({
  q: z.string().max(200).default(""),
  space: z.enum(spaces).optional(),
  category: z.uuid().optional(),
  tag: z.uuid().optional(),
  type: z.enum(types).optional(),
  subtype: z.string().trim().max(100).optional(),
  canon: z.enum(canons).optional(),
  sort: z.enum(["relevance", "name", "newest"]).default("relevance"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});

function priority(content: Content, query: string, approximateTitle?: string) {
  const title = normalize(content.title);
  if (title === query) return 0;
  if (content.aliases.some((alias) => normalize(alias) === query)) return 1;
  if (title.includes(query)) return 2;
  if (
    approximateTitle &&
    searchWords(title).some((word) => oneEditApart(approximateTitle, word))
  )
    return 3;
  if (normalize(JSON.stringify(content.metadata)).includes(query)) return 4;
  return 5;
}

export async function search(input: unknown, actor?: Actor | null) {
  const p = searchSchema.parse(input);
  const q = normalize(p.q);
  const words = searchWords(q);
  const approximateTitle =
    words.length === 1 && words[0].length >= 4 ? words[0] : undefined;
  const match = words
    .map((word) => {
      const stem = searchStem(word);
      return stem === word ? `"${word}"*` : `("${word}"* OR "${stem}")`;
    })
    .join(" AND ");

  return transaction(async (tx) => {
    const hits = await rows<{
      public_id: string;
      search_text: string;
      rank: number | null;
    }>(
      tx,
      sql`SELECT a.public_id,a.search_text,fts.rank
      FROM articles a
      LEFT JOIN (
        SELECT rowid,rank FROM articles_fts WHERE articles_fts MATCH ${match || '""'}
      ) fts ON a.search_id=fts.rowid
      WHERE ${readPredicate(actor)}
        ${p.space ? sql`AND published->>'space'=${p.space}` : sql``}
        ${p.category ? sql`AND published_category_id=${p.category}` : sql``}
        ${p.tag ? sql`AND EXISTS(SELECT 1 FROM article_tags WHERE article_id=a.id AND tag_id=${p.tag})` : sql``}
        ${p.subtype ? sql`AND published->>'$.metadata.subtype'=${p.subtype}` : sql``}
        ${p.canon ? sql`AND published->>'canonicity'=${p.canon}` : sql``}
        ${p.type ? sql`AND published->>'type'=${p.type}` : sql``}`,
    );

    const matching = new Map<string, number>();
    for (const hit of hits) {
      if (!q || hit.rank !== null || hit.search_text.includes(q)) {
        matching.set(hit.public_id, hit.rank ?? 0);
      } else if (words.some((word) => word.length >= 4)) {
        const indexed = searchWords(hit.search_text);
        if (
          words.every((word) =>
            indexed.some(
              (token) =>
                token.startsWith(word) ||
                (word.length >= 4 && oneEditApart(word, token)),
            ),
          )
        )
          matching.set(hit.public_id, 1);
      }
    }

    if (!matching.size) return { articles: [], total: 0, page: p.page };
    const articles = (
      await accessibleArticles(tx, actor, [...matching.keys()])
    ).sort((a, b) => {
      if (p.sort !== "relevance") {
        return (
          (p.sort === "newest"
            ? String(b.published_at).localeCompare(String(a.published_at))
            : 0) ||
          a.content.title.localeCompare(b.content.title, "ru") ||
          a.public_id.localeCompare(b.public_id)
        );
      }
      const first = priority(a.content, q, approximateTitle);
      const second = priority(b.content, q, approximateTitle);
      return (
        first - second ||
        (first >= 2
          ? matching.get(a.public_id)! - matching.get(b.public_id)!
          : 0) ||
        a.content.title.localeCompare(b.content.title, "ru") ||
        a.public_id.localeCompare(b.public_id)
      );
    });
    return {
      articles: articles.slice((p.page - 1) * 20, p.page * 20),
      total: articles.length,
      page: p.page,
    };
  }, "read");
}
