import type { Client } from "@libsql/client";

export const auditSchemaVersion = "006_audit_actor.sql";
export const auditIndex =
  "CREATE INDEX IF NOT EXISTS game_audit_by_actor\nON game_audit(actor_id, created_at DESC, id);";

export async function ensureAuditSchema(client: Client) {
  const marker = {
    sql: "SELECT 1 FROM migrations WHERE name=?",
    args: [auditSchemaVersion],
  };
  if ((await client.execute(marker)).rows.length) return;
  await client.batch(
    [
      auditIndex,
      {
        sql: "INSERT INTO migrations(name) VALUES(?) ON CONFLICT DO NOTHING",
        args: [auditSchemaVersion],
      },
    ],
    "write",
  );
}
