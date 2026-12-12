import { createHash } from "node:crypto";
import { migrateTurso } from "./turso-migrations";
import { rows, sql, transaction } from "../src/server/db";

const target = "014_economy_modifiers.sql";
const required = [
  "001_initial.sql", "002_game_role_defaults.sql", "003_wiki_search.sql",
  "004_neon_import.sql", "005_rbac_controls.sql", "006_audit_actor.sql", "007_game_turns.sql", "008_game_reports.sql", "009_administration_office.sql", "010_world_analytics.sql", "011_game_orders.sql", "012_reform_evaluation.sql", "013_game_effects.sql",
];
const protectedTables = [
  "users", "game_roles", "game_permissions", "game_role_permissions",
  "game_user_roles", "game_user_permissions", "categories", "tags", "articles",
  "article_revisions", "game_states", "game_state_members", "game_state_economies",
  "game_audit", "game_audit_system", "game_calendar", "game_turns", "game_state_turn_progress", "game_reports", "game_report_enrollment", "game_report_reviews", "game_metric_visibility", "aliases", "article_links", "article_tags", "game_orders", "game_order_revisions", "game_order_history", "game_verdicts", "game_verdict_revisions", "game_reform_metrics", "game_reform_ranges", "game_reform_criteria_draft", "game_reform_criteria_versions", "game_reform_criteria", "game_reform_results", "game_effects", "game_effect_revisions",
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
      const projection = table === "game_reports" ? sql`id,state_id,turn_id,author_id,status,version,economy_version,model_version,
        created_at,updated_at,submitted_at,report_baseline,report_input,report_result,report_final` : sql`*`;
      const data = await rows(tx, sql`SELECT ${projection} FROM ${sql.identifier(table)} ORDER BY rowid`);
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
    const [state] = await rows<{rules:number;reports:number;index_count:number}>(tx, sql`
      SELECT (SELECT count(*) FROM game_economy_modifier_rules) AS rules,
        (SELECT count(*) FROM game_reports WHERE modifier_revision IS NOT NULL) AS reports,
        (SELECT count(*) FROM sqlite_schema WHERE name='game_economy_modifier_rules_history' AND type='index') AS index_count`);
    if (state.rules || state.reports || state.index_count !== 1)
      throw new Error("Modifier migration preflight is not clean");
  }, "read");
  console.log(`Applied or confirmed ${target}. Verified ${protectedTables.length} original tables and foreign keys. No synthetic modifier was created.`);
} catch (error) {
  const known = ["Missing migration prerequisites", "Foreign key verification failed",
    "Unexpected migration applied", "Target migration marker missing",
    "Existing data differs across the migration window", "Modifier migration preflight is not clean"];
  const message = error instanceof Error ? error.message : "";
  console.error(known.includes(message) ? message : "Database checks or migration failed. Driver output withheld.");
  process.exitCode = 1;
}
