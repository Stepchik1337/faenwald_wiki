import { createHash } from "node:crypto";
import { migrateTurso } from "./turso-migrations";
import { rows, sql, transaction } from "../src/server/db";

const target = "008_game_reports.sql";
const required = [
  "001_initial.sql", "002_game_role_defaults.sql", "003_wiki_search.sql",
  "004_neon_import.sql", "005_rbac_controls.sql", "006_audit_actor.sql", "007_game_turns.sql",
];
const protectedTables = [
  "users", "game_roles", "game_permissions", "game_role_permissions",
  "game_user_roles", "game_user_permissions", "categories", "tags", "articles",
  "article_revisions", "game_states", "game_state_members", "game_state_economies",
  "game_audit", "game_audit_system", "game_calendar", "game_turns", "game_state_turn_progress",
];

async function probe() {
  return transaction(async (tx) => {
    const markers = (await rows<{ name: string }>(tx, sql`SELECT name FROM migrations ORDER BY name`))
      .map((row) => row.name);
    if (!required.every((name) => markers.includes(name))) {
      throw new Error("Missing migration prerequisites");
    }
    const checks: Record<string, { count: number, fingerprint: string }> = {};
    for (const table of protectedTables) {
      const data = await rows(tx, sql`SELECT * FROM ${sql.identifier(table)} ORDER BY rowid`);
      checks[table] = {
        count: data.length,
        fingerprint: createHash("sha256").update(JSON.stringify(data)).digest("hex"),
      };
    }
    if ((await rows(tx, sql`PRAGMA foreign_key_check`)).length) {
      throw new Error("Foreign key verification failed");
    }
    return { markers, checks };
  }, "read");
}

try {
  const before = await probe();
  const applied: string[] = [];
  await migrateTurso((name) => applied.push(name));
  if (applied.some((name) => name !== target)) throw new Error("Unexpected migration applied");
  const after = await probe();
  if (!after.markers.includes(target)) throw new Error("Target migration marker missing");
  if (JSON.stringify(before.checks) !== JSON.stringify(after.checks)) {
    throw new Error("Existing data differs across the migration window");
  }
  await transaction(async (tx) => {
    if ((await rows(tx, sql`SELECT 1 FROM game_reports LIMIT 1`)).length) {
      throw new Error("Unexpected report rows");
    }
    const missing = await rows(tx, sql`SELECT 1 FROM game_states s JOIN game_turns t ON t.status='ACTIVE'
      WHERE s.status='ACTIVE' AND NOT EXISTS (
        SELECT 1 FROM game_report_enrollment e JOIN game_turns f ON f.id=e.first_turn_id WHERE e.state_id=s.id AND f.number<=t.number
      ) LIMIT 1`);
    if (missing.length) throw new Error("Active state enrollment verification failed");
  }, "read");
  console.log(`Applied or confirmed ${target}. Verified ${protectedTables.length} original tables and foreign keys. No report was created.`);
} catch (error) {
  const known = ["Missing migration prerequisites", "Foreign key verification failed",
    "Unexpected migration applied", "Target migration marker missing",
    "Existing data differs across the migration window", "Unexpected report rows", "Active state enrollment verification failed"];
  const message = error instanceof Error ? error.message : "";
  console.error(known.includes(message) ? message : "Database checks or migration failed. Driver output withheld.");
  process.exitCode = 1;
}
