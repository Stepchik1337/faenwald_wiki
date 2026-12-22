import type { Actor, Content, PublicArticle } from "@/domain/content";
import { readPredicate, sanitizeContent } from "./articles";
import { db, rows, sql, type Executor } from "./db";

type Summary = Pick<
  PublicArticle,
  "id" | "public_id" | "access" | "status" | "published_at"
> & {
  content: Pick<
    Content,
    | "title"
    | "slug"
    | "description"
    | "categoryId"
    | "space"
    | "tagIds"
    | "type"
  >;
};

// Fetch list fields together so SQLite parses each published JSON document once.
// Drafts, bodies and full-text columns stay in Turso.
export async function articleIndex(
  reader?: Actor | null,
  ex: Executor = db,
): Promise<Summary[]> {
  const records = await rows<Omit<Summary, "content"> & { fields: string }>(
    ex,
    sql`
 SELECT id,public_id,status,access,published_at,
 json_extract(published,'$.title','$.slug','$.description','$.categoryId','$.space','$.tagIds','$.type') AS fields
 FROM articles WHERE ${readPredicate(reader)} ORDER BY published->>'title',public_id`,
  );
  return records.map(({ fields, ...row }) => {
    const [title, slug, description, categoryId, space, tagIds, type] =
      JSON.parse(fields);
    return {
      ...row,
      content: { title, slug, description, categoryId, space, tagIds, type },
    };
  });
}

export async function previewById(id: string, reader?: Actor | null) {
  const [record] = await rows<{
    id: string;
    title: string;
    description: string;
  }>(
    db,
    sql`
 SELECT public_id AS id,published->>'title' AS title,published->>'description' AS description
 FROM articles WHERE public_id=${id} AND ${readPredicate(reader)}`,
  );
  return record;
}

export async function articleDetail(id: string, reader?: Actor | null) {
  const [record] = await rows<{
    published: Content;
    revision: number;
    links: string;
  }>(
    db,
    sql`
 SELECT published, revision,
 (SELECT json_group_array(json_array(source_id,snippet)) FROM article_links
 WHERE target_id=articles.id) AS links
 FROM articles WHERE public_id=${id} AND ${readPredicate(reader)}`,
  );
  return record;
}

export function linkArticle(
  index: Summary[],
  id: string,
  detail: Awaited<ReturnType<typeof articleDetail>> | undefined,
) {
  const article = index.find((row) => row.public_id === id);
  if (!article || !detail) return null;
  const allowed = new Set(index.map((row) => row.public_id));
  const labels = new Map<string, string>();
  for (const [key, label] of JSON.parse(detail.links) as [string, string][]) {
    if (!labels.has(key)) labels.set(key, label);
  }
  return {
    ...article,
    revision: detail.revision,
    content: sanitizeContent(detail.published, allowed),
    backlinks: index.flatMap((row) =>
      labels.has(row.id) ? [{ ...row, label: labels.get(row.id) }] : [],
    ),
  };
}
