import { label } from "@/domain/i18n";
import { allows } from "@/domain/accounts";
import { requirePageActor, currentAccount } from "@/server/auth";
import { db, rows, sql } from "@/server/db";
import { type Article } from "@/domain/content";
import Link from "next/link";
export default async function Admin() {
  const [actor, account] = await Promise.all([
    requirePageActor(),
    currentAccount(),
  ]);
  const canEdit = allows(account, "wiki.article.edit");
  const articles = await rows<Article>(
    db,
    sql`SELECT * FROM articles ${actor.role === "Administrator" ? sql`` : sql`WHERE access<>'Administrator only' AND draft->>'access'<>'Administrator only'`} ORDER BY updated_at DESC LIMIT 200`,
  );
  const broken = await rows<{ source_id: string; target_label: string }>(
    db,
    sql`SELECT l.source_id,l.target_label FROM article_links l JOIN articles a ON a.id=l.source_id WHERE l.target_id IS NULL ${actor.role === "Administrator" ? sql`` : sql`AND a.access<>'Administrator only' AND a.draft->>'access'<>'Administrator only'`}`,
  );
  return (
    <>
      <h1>Редакция</h1>
      <p>Последние 200 статей. Черновики не меняют опубликованную версию.</p>
      <table className="admin-list">
        <thead>
          <tr>
            <th>Название</th>
            <th>Статус</th>
            <th>Версия</th>
          </tr>
        </thead>
        <tbody>
          {articles.map((a) => (
            <tr key={a.id}>
              <td>
                {canEdit ? (
                  <Link href={"/admin/edit/" + a.id}>{a.draft.title}</Link>
                ) : (
                  a.draft.title
                )}
                <small>{a.public_id}</small>
              </td>
              <td>
                {label(a.status)} · {label(a.access)}
              </td>
              <td>{a.version}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Неразрешённые внутренние ссылки</h2>
      {broken.length ? (
        broken.map((l, i) => (
          <p key={i}>
            {canEdit ? (
              <Link href={"/admin/edit/" + l.source_id}>{l.target_label}</Link>
            ) : (
              l.target_label
            )}
          </p>
        ))
      ) : (
        <p>Неразрешённых ссылок нет.</p>
      )}
    </>
  );
}
