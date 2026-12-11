import { allows } from "@/domain/accounts";
import { editorLinkTargets } from "@/server/reading";
import { categories, tags } from "@/server/articles";
import { db, rows, sql } from "@/server/db";
import { requirePageActor, currentAccount } from "@/server/auth";
import { type Article, type Content } from "@/domain/content";
import { Editor } from "@/components/Editor";
import { notFound } from "next/navigation";
export default async function Edit({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [actor, account] = await Promise.all([
    requirePageActor(),
    currentAccount(),
  ]);
  if (!allows(account, "wiki.article.edit")) notFound();
  const { id } = await params;
  const { saved } = await searchParams;
  if (!/^[a-f\d-]{36}$/.test(id)) notFound();
  const [a] = await rows<Article>(
    db,
    sql`SELECT * FROM articles WHERE id=${id}`,
  );
  if (
    !a ||
    (actor.role !== "Administrator" &&
      (a.access === "Administrator only" ||
        a.draft.access === "Administrator only"))
  )
    notFound();
  const history = await rows<{
    number: number;
    comment: string;
    created_at: string;
    name: string;
    snapshot: Content;
  }>(
    db,
    sql`SELECT r.number,r.comment,r.created_at,r.snapshot,u.name FROM article_revisions r JOIN users u ON u.id=r.author_id WHERE article_id=${id} ${actor.role === "Administrator" ? sql`` : sql`AND snapshot->>'access'<>'Administrator only'`} ORDER BY number DESC`,
  );
  return (
    <>
      <h1>Редактирование статьи</h1>
      <Editor
        initialTargets={await editorLinkTargets()}
        initialMessage={
          saved === "publish"
            ? "Изменения сохранены."
            : saved === "save"
              ? "Черновик сохранён. Публичная версия не изменена."
              : ""
        }
        initial={a}
        categories={await categories()}
        tags={await tags()}
        role={actor.role}
        canPublish={allows(account, "wiki.article.publish")}
        canArchive={allows(account, "wiki.article.archive")}
        history={history}
      />
    </>
  );
}
