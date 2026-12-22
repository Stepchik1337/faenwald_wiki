import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db, sql, rows, transaction, now } from "./db";
import { RequestError } from "./http";
import { publicPredicate } from "./articles";

const identity = {
  article: z.string().regex(/^FW-[A-Z]+-\d+$/),
  revision: z.number().int().positive(),
};
const input = z.discriminatedUnion("action", [
  z.object({
    ...identity,
    action: z.literal("submit"),
    kind: z.enum(["comment", "proposal"]),
    body: z.string().trim().min(1).max(4000),
  }),
  z.object({
    ...identity,
    action: z.literal("review"),
    id: z.uuid(),
    decision: z.enum(["accepted", "rejected"]),
  }),
]);

export type Feedback = {
  id: string;
  kind: "comment" | "proposal";
  body: string;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
};

export function feedbackFor(
  article: string,
  revision: number,
  user: string | null,
  moderator: boolean,
) {
  return rows<Feedback>(
    db,
    sql`
 SELECT f.id,f.kind,f.body,f.status,f.created_at FROM wiki_feedback f
 WHERE f.article_id=(SELECT id FROM articles WHERE public_id=${article} AND revision=${revision} AND ${publicPredicate})
 AND f.revision=${revision}
 AND ((f.status='accepted' AND f.kind='comment') OR f.author_id=${user} OR ${moderator ? 1 : 0}=1)
 ORDER BY CASE WHEN f.status='pending' THEN 0 ELSE 1 END,f.created_at DESC LIMIT 100`,
  );
}
export async function writeFeedback(
  data: unknown,
  user: string,
  moderator: boolean,
) {
  const p = input.parse(data);
  if (p.action === "review" && !moderator)
    throw new RequestError(403, "Нет права на модерацию");
  return transaction(async (tx) => {
    const [article] = await rows<{ id: string }>(
      tx,
      sql`SELECT id FROM articles WHERE public_id=${p.article} AND revision=${p.revision} AND ${publicPredicate}`,
    );
    if (!article)
      throw new RequestError(
        409,
        "Публикация недоступна или обновилась. Перезагрузите страницу.",
      );
    if (p.action === "submit") {
      const [recent] = await rows<{ n: number }>(
        tx,
        sql`SELECT count(*) n FROM wiki_feedback WHERE author_id=${user} AND created_at>=strftime('%Y-%m-%dT%H:%M:%f','now','-15 minutes')`,
      );
      if (recent.n >= 10)
        throw new RequestError(429, "Повторите через 15 минут.");
      await tx.execute(
        sql`INSERT INTO wiki_feedback(id,article_id,revision,author_id,kind,body) VALUES(${randomUUID()},${article.id},${p.revision},${user},${p.kind},${p.body})`,
      );
    } else {
      const result = await tx.execute(
        sql`UPDATE wiki_feedback SET status=${p.decision},reviewer_id=${user},reviewed_at=${now} WHERE id=${p.id} AND article_id=${article.id} AND revision=${p.revision} AND status='pending'`,
      );
      if (result.rowsAffected !== 1)
        throw new RequestError(409, "Запись уже обработана или недоступна.");
    }
  });
}
