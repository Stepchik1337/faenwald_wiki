import { cache } from "react";
import { RequestError } from "@/server/http";
import { jsonBatches } from "./json-batches";
import { indexedTerms } from "./search-terms";
import { audit } from "./accounts";
import { randomUUID } from "node:crypto";
import { db, rows, sql, now, transaction, type Executor } from "./db";
import {
  canRead,
  contentSchema,
  normalize,
  wikiTokens,
  mapWikiLinks,
  type Content,
  type Article,
  type Actor,
  type PublicArticle,
} from "@/domain/content";
export type Category = {
  id: string;
  name: string;
  space: Content["space"];
  parent_id: string | null;
};
export type Tag = { id: string; name: string };
export const publicPredicate = sql`status='Published' AND access='Public'`;
export function readPredicate(actor?: Actor | null) {
  return !actor
    ? publicPredicate
    : actor.role === "Administrator"
      ? sql`status='Published'`
      : sql`status='Published' AND access IN ('Public','Restricted')`;
}
const listCategories = (ex: Executor) =>
  rows<Category>(ex, sql`SELECT * FROM categories ORDER BY name`);
const listTags = (ex: Executor) =>
  rows<Tag>(ex, sql`SELECT * FROM tags ORDER BY name`);
const requestCategories = cache(() => listCategories(db));
const requestTags = cache(() => listTags(db));
// Transactions must see their own writes.
export function categories(ex: Executor = db) {
  return ex === db ? requestCategories() : listCategories(ex);
}
export function tags(ex: Executor = db) {
  return ex === db ? requestTags() : listTags(ex);
}
export function articleUrl(a: {
  public_id: string;
  content: Pick<Content, "slug">;
}) {
  return `/a/${a.public_id}/${encodeURIComponent(a.content.slug)}`;
}
export async function publicArticleLinks(titles: ReadonlySet<string>) {
  if (titles.size === 0) return {};
  const matches = await rows<{
    public_id: string;
    slug: string;
    title: string;
  }>(
    db,
    sql`SELECT public_id,published->>'slug' AS slug,published->>'title' AS title
      FROM articles WHERE ${publicPredicate} AND published->>'title' IN
      (${sql.join(
        [...titles].map((title) => sql`${title}`),
        sql`,`,
      )})
      ORDER BY public_id`,
  );
  return Object.fromEntries(
    matches.map(({ public_id, slug, title }) => [
      title,
      articleUrl({ public_id, content: { slug } }),
    ]),
  );
}
export async function publicArticles(
  ex: Executor = db,
): Promise<PublicArticle[]> {
  return accessibleArticles(ex, null);
}
export async function accessibleArticles(
  ex: Executor = db,
  actor?: Actor | null,
  ids?: string[],
): Promise<PublicArticle[]> {
  const records = await rows<Article>(
    ex,
    sql`SELECT id,public_id,status,access,version,revision,author_id,created_at,updated_at,published_at,${ids ? sql`CASE WHEN public_id IN (SELECT value FROM json_each(${JSON.stringify(ids)})) THEN published END` : sql`published`} AS published FROM articles WHERE ${readPredicate(actor)} ORDER BY published->>'title'`,
  );
  const allowed = new Set(records.map((a) => a.public_id));
  return records
    .filter((a) => a.published)
    .map((a) => ({
      id: a.id,
      public_id: a.public_id,
      status: a.status,
      access: a.access,
      version: a.version,
      revision: a.revision,
      author_id: a.author_id,
      created_at: a.created_at,
      updated_at: a.updated_at,
      published_at: a.published_at,
      content: sanitizeContent(a.published!, allowed),
    }));
}
export function sanitizeContent(c: Content, allowed: Set<string>): Content {
  const filter = (v: unknown): unknown =>
    typeof v === "string" && /^FW-[A-Z]+-\d+$/.test(v)
      ? allowed.has(v)
        ? v
        : null
      : Array.isArray(v)
        ? v.map(filter).filter((v) => v !== null)
        : v && typeof v === "object"
          ? Object.fromEntries(
              Object.entries(v)
                .map(([k, val]) => [k, filter(val)])
                .filter(([, v]) => v !== null),
            )
          : v;
  const markdown = c.markdown.replace(
    /\[\[(FW-[A-Z]+-\d+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g,
    (raw, id) => (allowed.has(id) ? raw : "[Недоступная ссылка]"),
  );
  return {
    ...c,
    markdown,
    metadata: filter(c.metadata) as Content["metadata"],
    relations: filter(
      c.relations.filter((r) => allowed.has(r.target)),
    ) as Content["relations"],
  };
}
export async function refreshSearchIndex(tx: Executor) {
  const records = await rows<
    Article & { search_text: string; search_terms: string }
  >(tx, sql`SELECT * FROM articles WHERE status='Published'`);
  const allowed = new Set(
    records.filter((a) => a.access === "Public").map((a) => a.public_id),
  );
  const cats = await categories(tx);
  const ts = await tags(tx);
  const updates = records.flatMap((a) => {
    const c = sanitizeContent(a.published!, allowed);
    const text = normalize(
      [
        c.title,
        ...c.aliases,
        c.description,
        c.markdown,
        c.type,
        JSON.stringify(c.metadata),
        ...ts.filter((t) => c.tagIds.includes(t.id)).map((t) => t.name),
        cats.find((t) => t.id === c.categoryId)?.name,
        a.public_id,
      ].join(" "),
    );
    if (text === a.search_text && a.search_terms) return [];
    return [{ id: a.id, search_text: text, search_terms: indexedTerms(text) }];
  });
  for (const batch of jsonBatches(updates)) {
    await tx.execute(
      sql`UPDATE articles AS a SET search_text=v.value->>'search_text', search_terms=v.value->>'search_terms'
        FROM json_each(${batch}) AS v WHERE a.id=v.value->>'id'`,
    );
  }
}
async function validateReferences(c: Content, tx: Executor, actor: Actor) {
  if (c.categoryId) {
    const [category] = await rows<Category>(
      tx,
      sql`SELECT * FROM categories WHERE id=${c.categoryId}`,
    );
    if (!category || category.space !== c.space)
      throw new RequestError(400, "Категория не принадлежит пространству");
  }
  const validTags = await tags(tx);
  if (c.tagIds.some((id) => !validTags.some((t) => t.id === id)))
    throw new RequestError(400, "Неизвестный тег");
  const all = await rows<Article>(
    tx,
    sql`SELECT * FROM articles ${actor.role === "Administrator" ? sql`` : sql`WHERE access<>'Administrator only' AND draft->>'access'<>'Administrator only'`}`,
  );
  const ids = new Set(all.map((a) => a.public_id));
  const check = (v: unknown): void => {
    if (typeof v === "string" && /^FW-[A-Z]+-\d+$/.test(v) && !ids.has(v))
      throw new RequestError(400, `Неизвестный ID ${v}`);
    if (Array.isArray(v)) v.forEach(check);
    else if (v && typeof v === "object") Object.values(v).forEach(check);
  };
  check(c.metadata);
  c.relations.forEach((r) => check(r.target));
}
async function resolveLinks(content: Content, tx: Executor, actor: Actor) {
  const all = await rows<Article>(
    tx,
    sql`SELECT * FROM articles ${actor.role === "Administrator" ? sql`` : sql`WHERE access<>'Administrator only' AND draft->>'access'<>'Administrator only'`}`,
  );
  const lookup = (target: string) =>
    all.filter(
      (a) =>
        a.public_id === target ||
        [
          a.draft.title,
          ...a.draft.aliases,
          a.published?.title,
          ...(a.published?.aliases || []),
        ].some((n) => n && normalize(n) === normalize(target)),
    );
  const links: {
    targetId: string | null;
    label: string;
    section: string;
    snippet: string;
  }[] = [];
  const replacements = new Map<string, string>();
  for (const token of wikiTokens(content.markdown)) {
    const found = lookup(token.target);
    if (found.length > 1)
      throw new RequestError(
        400,
        `Неоднозначная ссылка «${token.target}». Используйте постоянный ID.`,
      );
    const target = found[0];
    links.push({
      targetId: target?.id || null,
      label: token.target,
      section: token.section,
      snippet: token.label,
    });
    if (target)
      replacements.set(
        token.raw,
        `[[${target.public_id}${token.section ? "#" + token.section : ""}|${token.label}]]`,
      );
  }
  return {
    content: {
      ...content,
      markdown: mapWikiLinks(
        content.markdown,
        (raw) => replacements.get(raw) || raw,
      ),
    },
    links,
    targetIds: new Map(all.map((a) => [a.public_id, a.id])),
  };
}
export async function saveArticle(
  input: unknown,
  actor: Actor,
  options: {
    id?: string;
    version?: number;
    publish?: boolean;
    comment?: string;
    administrative?: boolean;
  },
) {
  let c = contentSchema.parse(input);
  if (c.access === "Administrator only" && actor.role !== "Administrator")
    throw new RequestError(403, "Недостаточно прав");
  return transaction(async (tx) => {
    await validateReferences(c, tx, actor);
    let a: Article;
    if (options.id) {
      [a] = await rows<Article>(
        tx,
        sql`SELECT * FROM articles WHERE id=${options.id}`,
      );
      if (
        !a ||
        ((a.access === "Administrator only" ||
          a.draft.access === "Administrator only") &&
          actor.role !== "Administrator")
      )
        throw new RequestError(403, "Статья недоступна");
      if (a.version !== options.version)
        throw new RequestError(
          409,
          "Конфликт редакций. Обновите страницу перед сохранением.",
        );
    } else {
      const [sequence] = await rows<{ last_value: number }>(
        tx,
        sql`UPDATE article_public_sequence SET last_value=last_value+1 WHERE singleton=1 RETURNING last_value`,
      );
      const publicId = "FW-ART-" + String(sequence.last_value).padStart(6, "0");
      [a] = await rows<Article>(
        tx,
        sql`INSERT INTO articles(id,public_id,draft,author_id) VALUES(${randomUUID()},${publicId},${JSON.stringify(c)},${actor.id}) RETURNING *`,
      );
    }
    const resolved = await resolveLinks(c, tx, actor);
    c = resolved.content;
    if (options.publish) {
      if (a.published) {
        await tx.execute(
          sql`INSERT INTO article_revisions(id,article_id,number,snapshot,author_id,comment) VALUES(${randomUUID()},${a.id},${a.revision},${JSON.stringify(a.published)},${actor.id},${options.comment || "Публикация новой редакции"})`,
        );
        await tx.execute(
          sql`INSERT INTO redirects(path,article_id) VALUES(${`/a/${a.public_id}/${a.published.slug}`},${a.id}) ON CONFLICT DO NOTHING`,
        );
      }
      await tx.execute(sql`DELETE FROM article_links WHERE source_id=${a.id}`);
      await tx.execute(
        sql`INSERT INTO article_links(source_id,target_id,target_label,section,snippet) SELECT ${a.id},value->>'targetId',value->>'label',value->>'section',value->>'snippet'
          FROM json_each(${JSON.stringify(resolved.links)}) WHERE true ON CONFLICT DO NOTHING`,
      );
      await tx.execute(sql`DELETE FROM aliases WHERE article_id=${a.id}`);
      await tx.execute(
        sql`INSERT INTO aliases(article_id,name) SELECT ${a.id},value FROM json_each(${JSON.stringify([...new Set(c.aliases)])})`,
      );
      await tx.execute(sql`DELETE FROM article_tags WHERE article_id=${a.id}`);
      await tx.execute(
        sql`INSERT INTO article_tags(article_id,tag_id) SELECT ${a.id},value FROM json_each(${JSON.stringify([...new Set(c.tagIds)])})`,
      );
      await tx.execute(
        sql`DELETE FROM entity_relations WHERE source_id=${a.id}`,
      );
      const relationRows = c.relations.map((r) => ({
        id: randomUUID(),
        target_id: resolved.targetIds.get(r.target),
        type: r.type,
        metadata: r.metadata,
        starts: r.starts || null,
        ends: r.ends || null,
      }));
      await tx.execute(
        sql`INSERT INTO entity_relations(id,source_id,target_id,type,metadata,starts,ends) SELECT value->>'id',${a.id},value->>'target_id',value->>'type',value->'metadata',value->>'starts',value->>'ends'
          FROM json_each(${JSON.stringify(relationRows)}) WHERE true ON CONFLICT(source_id,target_id,type) DO NOTHING`,
      );
      await tx.execute(
        sql`UPDATE articles SET draft=${JSON.stringify(c)},published=${JSON.stringify(c)},status='Published',access=${c.access},revision=revision+1,version=version+1,published_at=${now},updated_at=${now} WHERE id=${a.id}`,
      );
      await refreshSearchIndex(tx);
    } else
      await tx.execute(
        sql`UPDATE articles SET draft=${JSON.stringify(c)},version=version+1,updated_at=${now} WHERE id=${a.id}`,
      );
    await tx.execute(
      sql`UPDATE articles SET draft_category_id=${c.categoryId} ${options.publish ? sql`,published_category_id=${c.categoryId}` : sql``} WHERE id=${a.id}`,
    );
    if (options.administrative)
      await audit(
        tx,
        actor.id,
        options.publish ? "wiki.publish" : "wiki.save",
        a.id,
        {
          fromVersion: options.id ? a.version : null,
          toVersion: a.version + 1,
          before: options.id ? a.status : null,
          after: options.publish ? "Published" : a.status,
        },
      );
    return (
      await rows<Article>(tx, sql`SELECT * FROM articles WHERE id=${a.id}`)
    )[0];
  });
}
export async function changeStatus(
  id: string,
  status: "Draft" | "Archived",
  version: number,
  actor: Actor,
  administrative = false,
) {
  return transaction(async (tx) => {
    const [a] = await rows<Article>(
      tx,
      sql`SELECT * FROM articles WHERE id=${id}`,
    );
    if (!a || a.version !== version)
      throw new RequestError(409, "Конфликт редакций");
    if (
      (a.access === "Administrator only" ||
        a.draft.access === "Administrator only") &&
      actor.role !== "Administrator"
    )
      throw new RequestError(403, "Доступ запрещён");
    await tx.execute(
      sql`UPDATE articles SET status=${status},version=version+1,updated_at=${now} WHERE id=${id}`,
    );
    await refreshSearchIndex(tx);
    if (administrative)
      await audit(tx, actor.id, "wiki.status", a.id, {
        from: a.status,
        to: status,
      });
    return (
      await rows<Article>(tx, sql`SELECT * FROM articles WHERE id=${id}`)
    )[0];
  });
}
export async function restoreRevision(
  id: string,
  number: number,
  version: number,
  actor: Actor,
  administrative = false,
) {
  const [revision] = await rows<{ snapshot: Content }>(
    db,
    sql`SELECT snapshot FROM article_revisions WHERE article_id=${id} AND number=${number}`,
  );
  if (!revision) throw new RequestError(400, "Редакция не найдена");
  const currentTags = await tags();
  const redirects = await rows<{ old_id: string; target_id: string }>(
    db,
    sql`SELECT * FROM tag_redirects`,
  );
  const restored = {
    ...revision.snapshot,
    tagIds: [
      ...new Set(
        revision.snapshot.tagIds.map(
          (id) => redirects.find((r) => r.old_id === id)?.target_id || id,
        ),
      ),
    ].filter((id) => currentTags.some((t) => t.id === id)),
    categoryId: (await categories()).some(
      (c) => c.id === revision.snapshot.categoryId,
    )
      ? revision.snapshot.categoryId
      : null,
  };
  return saveArticle(restored, actor, {
    id,
    version,
    publish: true,
    comment: `Восстановлена редакция ${number}`,
    administrative,
  });
}
export async function readableArticle(id: string, actor?: Actor | null) {
  const [a] = await rows<Article>(
    db,
    sql`SELECT * FROM articles WHERE public_id=${id}`,
  );
  if (!a || !canRead(a, actor)) return null;
  return a;
}
