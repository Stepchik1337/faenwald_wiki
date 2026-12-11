import { randomUUID } from "node:crypto";
import { createClient } from "@libsql/client";

const role = "SUPERADMIN";
const name = "Администратор";
const client = createClient({
  url: process.env.TURSO_DATABASE_URL.replace(/^libsql:/, "https:"),
  authToken: process.env.TURSO_AUTH_TOKEN,
});
const tx = await client.transaction("write");
const query = (sql, ...args) => tx.execute({ sql, args });
const failures = {
  noAccount: "No user has the exact requested display name.",
  ambiguous: "Multiple users have the exact requested display name.",
  suspended: "The uniquely matched user is suspended.",
  incomplete: "The ordinary role does not currently have every catalog permission.",
};
try {
  const { rows } = await query("SELECT id,suspended FROM users WHERE name=? LIMIT 2", name);
  if (!rows.length) throw new Error(failures.noAccount);
  if (rows.length !== 1) throw new Error(failures.ambiguous);
  const target = rows[0];
  if (target.suspended) throw new Error(failures.suspended);
  const { rows: missing } = await query(
    "SELECT id FROM game_permissions EXCEPT SELECT permission_id FROM game_role_permissions WHERE role_id=?",
    role,
  );
  if (missing.length) throw new Error(failures.incomplete);
  const { rows: existing } = await query("SELECT 1 FROM game_user_roles WHERE role_id=? LIMIT 1", role);
  const { rowsAffected } = await query(
    "INSERT INTO game_user_roles (user_id,role_id) VALUES (?,?) ON CONFLICT DO NOTHING", target.id, role,
  );
  if (rowsAffected) {
    await query("INSERT INTO game_audit(id,actor_id,action,object_id,changes) VALUES (?,?,?,?,?)",
      randomUUID(), target.id, existing.length ? "role.grant" : "role.bootstrap", target.id,
      JSON.stringify({ role, before: false, after: true, source: "authorized operator via GitHub Actions", userId: target.id }),
    );
  }
  await tx.commit();
  const verification = await client.execute({
    sql: "SELECT count(*) AS total FROM game_user_roles ur JOIN users u ON u.id=ur.user_id WHERE u.id=? AND NOT u.suspended AND ur.role_id=?",
    args: [target.id, role],
  });
  if (verification.rows[0].total !== 1) throw new Error("Verification failed.");
  console.log(rowsAffected
    ? "Ordinary role granted and audited. Active account and full permission catalog verified."
    : "The active account already holds the ordinary role. Full permission catalog verified.");
} catch (error) {
  console.error(Object.values(failures).includes(error.message) ? error.message : "Production role assignment or verification failed.");
  process.exitCode = 1;
} finally {
  tx.close();
  client.close();
}
