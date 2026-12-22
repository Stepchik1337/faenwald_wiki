import type { Client } from "@libsql/client";

export const feedbackVersion = "018_wiki_feedback.sql";
export const feedbackSchema = `CREATE TABLE IF NOT EXISTS wiki_feedback (
 id TEXT PRIMARY KEY NOT NULL,
 article_id TEXT NOT NULL REFERENCES articles(id),
 revision INTEGER NOT NULL,
 author_id TEXT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('comment','proposal')),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
 reviewer_id TEXT REFERENCES users(id),
 reviewed_at TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wiki_feedback_article ON wiki_feedback(article_id,revision,status,created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wiki_feedback_author ON wiki_feedback(author_id,created_at);`;

export async function ensureFeedbackSchema(client: Client) {
  const marker = await client.execute({
    sql: "SELECT 1 FROM migrations WHERE name=?",
    args: [feedbackVersion],
  });
  if (marker.rows.length) return;
  await client.batch(
    [
      ...feedbackSchema.split("--> statement-breakpoint").map((s) => s.trim()),
      {
        sql: "INSERT INTO migrations(name) VALUES(?) ON CONFLICT DO NOTHING",
        args: [feedbackVersion],
      },
    ],
    "write",
  );
}
