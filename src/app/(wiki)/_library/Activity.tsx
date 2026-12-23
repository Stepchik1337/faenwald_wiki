import { actor, currentAccount } from "@/server/auth";
import { allows } from "@/domain/accounts";
import { readPredicate, articleUrl } from "@/server/articles";
import { db, rows, sql } from "@/server/db";
import Link from "next/link";
import s from "./library.module.css";

// Each snapshot is the previous version, saved by the publisher of number + 1.
// Do not expose snapshots, editorial notes, or private account details.
export async function publications(article = "", page = 1, size = 30) {
  const reader = await actor();
  const showAuthor = allows(await currentAccount(), "audit.read");
  const visible = readPredicate(reader);
  return rows<{
    public_id: string;
    title: string;
    slug: string;
    num: number;
    stamp: string | null;
    author: string | null;
    total: number;
  }>(
    db,
    sql`
WITH readable AS (
 SELECT id,public_id,published->>'title' title,published->>'slug' slug,revision,published_at,author_id FROM articles
 WHERE ${visible} ${article ? sql`AND public_id=${article}` : sql``}
), events AS (
 SELECT a.public_id,a.title,a.slug,a.revision num,a.published_at stamp,CASE WHEN a.revision=1 THEN a.author_id ELSE r.author_id END publisher
 FROM readable a LEFT JOIN article_revisions r ON r.article_id=a.id AND r.number=a.revision-1
 UNION ALL
 SELECT a.public_id,a.title,a.slug,r.number+1,r.created_at,r.author_id
 FROM readable a JOIN article_revisions r ON r.article_id=a.id
 JOIN article_revisions next ON next.article_id=a.id AND next.number=r.number+1
 WHERE r.number+1<a.revision AND next.snapshot->>'access'='Public'
 UNION ALL
 SELECT a.public_id,a.title,a.slug,1,
 (SELECT min(created_at) FROM game_audit WHERE action='wiki.publish' AND object_id=a.id AND created_at<r.created_at),a.author_id
 FROM readable a JOIN article_revisions r ON r.article_id=a.id AND r.number=1
 WHERE r.snapshot->>'access'='Public' AND a.revision>1
)
SELECT public_id,title,slug,num,stamp,${showAuthor ? sql`(SELECT name FROM users WHERE id=publisher)` : sql`NULL`} author,count(*) OVER() total
FROM events ORDER BY stamp DESC,public_id,num DESC LIMIT ${size} OFFSET ${(page - 1) * size}`,
  );
}
export function Activity({
  events,
  compact = false,
}: {
  events: Awaited<ReturnType<typeof publications>>;
  compact?: boolean;
}) {
  return (
    <div>
      {events.map((e) => (
        <div key={e.public_id + ":" + e.num} className={s.event}>
          <Link href={articleUrl({ public_id: e.public_id, content: e })}>
            {e.title}
          </Link>
          <small>
            {e.num === 1 ? "Публикация" : "Редакция " + e.num} ·{" "}
            {e.stamp
              ? new Date(e.stamp).toLocaleString("ru-RU", {
                  dateStyle: "medium",
                  timeStyle: compact ? undefined : "short",
                  timeZone: "UTC",
                })
              : "Дата не сохранена"}
            {e.author && " · " + e.author}
          </small>
          {!compact && (
            <Link href={"/catalog/changes?article=" + e.public_id}>
              История правок →
            </Link>
          )}
        </div>
      ))}
      {!events.length && <p>Нет доступных публикаций.</p>}
    </div>
  );
}
