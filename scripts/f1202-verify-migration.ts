import { createHash } from "node:crypto";
import { migrateTurso } from "./turso-migrations";
import { rows, sql, transaction } from "../src/server/db";

const target = "012_reform_evaluation.sql";
const newKeys = sql`('reforms.read','reforms.manage','reforms.evaluate')`;
const playerKeys = sql`('reforms.read')`;
const required = [
  "001_initial.sql", "002_game_role_defaults.sql", "003_wiki_search.sql",
  "004_neon_import.sql", "005_rbac_controls.sql", "006_audit_actor.sql", "007_game_turns.sql", "008_game_reports.sql", "009_administration_office.sql", "010_world_analytics.sql", "011_game_orders.sql",
];
const protectedTables = [
  "users", "game_roles", "game_permissions", "game_role_permissions",
  "game_user_roles", "game_user_permissions", "categories", "tags", "articles",
  "article_revisions", "game_states", "game_state_members", "game_state_economies",
  "game_audit", "game_audit_system", "game_calendar", "game_turns", "game_state_turn_progress", "game_reports", "game_report_enrollment", "game_report_reviews", "game_metric_visibility", "aliases", "article_links", "article_tags", "game_orders", "game_order_revisions", "game_order_history", "game_verdicts", "game_verdict_revisions",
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
      const filter = table === "game_permissions" ? sql`WHERE id NOT IN ${newKeys}` :
        table === "game_role_permissions"
          ? sql`WHERE NOT ((role_id = 'SUPERADMIN' AND permission_id IN ${newKeys}) OR (role_id = 'PLAYER' AND permission_id IN ${playerKeys}))`
          : sql``;
      const data = await rows(tx, sql`SELECT * FROM ${sql.identifier(table)} ${filter} ORDER BY rowid`);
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
    if ((await rows(tx, sql`SELECT 1 FROM game_reform_metrics UNION ALL SELECT 1 FROM game_reform_criteria_versions UNION ALL SELECT 1 FROM game_reform_results LIMIT 1`)).length) {
      throw new Error("Unexpected reform presets or effects");
    }
    const keys = await rows(tx, sql`SELECT id FROM game_permissions WHERE id IN ${newKeys}`);
    const grants = await rows(tx, sql`SELECT permission_id FROM game_role_permissions WHERE role_id = 'SUPERADMIN' AND permission_id IN ${newKeys}`);
    const players = await rows(tx, sql`SELECT permission_id FROM game_role_permissions WHERE role_id='PLAYER' AND permission_id IN ${playerKeys}`);
    if (keys.length !== 3 || grants.length !== 3 || players.length !== 1) throw new Error("Unexpected reform permissions");
  }, "read");
  console.log(`Applied or confirmed ${target}. Verified ${protectedTables.length} original tables and foreign keys. No reform presets or effects were created.`);
} catch (error) {
  const known = ["Missing migration prerequisites", "Foreign key verification failed",
    "Unexpected migration applied", "Target migration marker missing",
    "Existing data differs across the migration window", "Unexpected reform presets or effects", "Unexpected reform permissions"];
  const message = error instanceof Error ? error.message : "";
  console.error(known.includes(message) ? message : "Database checks or migration failed. Driver output withheld.");
  process.exitCode = 1;
}
