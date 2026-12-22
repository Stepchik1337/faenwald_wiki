import { atlasPosition } from "@/domain/atlas";
import { label } from "@/domain/i18n";
import { metadataFields } from "@/domain/content";
import type { Actor, Content, PublicArticle } from "@/domain/content";
import { articleUrl, readPredicate, sanitizeContent } from "./articles";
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
    | "canonicity"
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
 json_extract(published,'$.title','$.slug','$.description','$.categoryId','$.space','$.tagIds','$.type','$.canonicity') AS fields
 FROM articles WHERE ${readPredicate(reader)} ORDER BY published->>'title',public_id`,
  );
  return records.map(({ fields, ...row }) => {
    const [
      title,
      slug,
      description,
      categoryId,
      space,
      tagIds,
      type,
      canonicity,
    ] = JSON.parse(fields);
    return {
      ...row,
      content: {
        title,
        slug,
        description,
        categoryId,
        space,
        tagIds,
        type,
        canonicity,
      },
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

export async function articleConnections(
  index: Summary[],
  node: NonNullable<ReturnType<typeof linkArticle>>,
  reader: Actor | null,
  family: boolean,
) {
  const id = node.public_id;
  const incoming = await rows<{ public_id: string; kind: string }>(
    db,
    sql`
  SELECT a.public_id, r.value->>'type' AS kind FROM articles a,
  json_each(a.published,'$.relations') r
  WHERE ${readPredicate(reader)} AND r.value->>'target'=${id}
 `,
  );
  const articles = new Map(index.map((a) => [a.public_id, a]));
  const before = new Map<string, Set<string>>(),
    after = new Map<string, Set<string>>();
  function add(side: typeof before, target: string, kind: string) {
    if (!articles.has(target) || target === id) return;
    if (
      family &&
      !["parent_of", "dynasty", "founder", "relatives", "members"].includes(
        kind,
      )
    )
      return;
    const kinds = side.get(target) ?? new Set();
    kinds.add(label(kind));
    side.set(target, kinds);
  }
  for (const item of incoming) add(before, item.public_id, item.kind);
  for (const item of node.backlinks) add(before, item.public_id, "Упоминание");
  for (const item of node.content.relations) add(after, item.target, item.type);
  for (const { key, kind } of metadataFields(node.content.type)) {
    const value = node.content.metadata[key];
    if (kind === "one" && typeof value === "string") add(after, value, key);
    if (kind === "many" && Array.isArray(value))
      for (const target of value) add(after, target, key);
  }

  return { before, after, articles };
}

export async function atlasPoints(reader: Actor | null) {
  const points = await rows<{
    public_id: string;
    title: string;
    slug: string;
    kind: string;
    canon: string;
    position: string;
  }>(
    db,
    sql`
 SELECT public_id,published->>'title' AS title,published->>'slug' AS slug,published->>'type' AS kind,
 published->>'canonicity' AS canon,published->'$.metadata.atlas' AS position
 FROM articles WHERE ${readPredicate(reader)} AND json_type(published,'$.metadata.atlas')='object'
 ORDER BY title,public_id`,
  );
  return points.flatMap((p) => {
    const parsed = atlasPosition.safeParse(JSON.parse(p.position));
    return parsed.success
      ? [
          {
            ...parsed.data,
            id: p.public_id,
            title: p.title,
            url: articleUrl({
              public_id: p.public_id,
              content: { slug: p.slug },
            }),
            layer: label(p.kind),
            canon: p.canon === "Canon",
          },
        ]
      : [];
  });
}
