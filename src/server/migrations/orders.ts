import type { Client } from "@libsql/client";

export const orderSchemaVersion = "017_order_continuations.sql";
export const orderTable = `CREATE TABLE IF NOT EXISTS game_order_continuations (
  order_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  continuation TEXT NOT NULL,
  PRIMARY KEY(order_id, revision),
  FOREIGN KEY(order_id, revision) REFERENCES game_order_revisions(order_id, revision) ON DELETE RESTRICT
);`;

export async function ensureOrderSchema(client: Client) {
  const marker = {
    sql: "SELECT 1 FROM migrations WHERE name=?",
    args: [orderSchemaVersion],
  };
  if ((await client.execute(marker)).rows.length) return;
  await client.batch(
    [
      orderTable,
      {
        sql: "INSERT INTO migrations(name) VALUES(?) ON CONFLICT DO NOTHING",
        args: [orderSchemaVersion],
      },
    ],
    "write",
  );
}
