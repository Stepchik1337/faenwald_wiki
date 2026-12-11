import { createHash } from "node:crypto";
import { migrateTurso } from "./turso-migrations";
import { rows, sql, transaction } from "../src/server/db";

const target = "013_game_effects.sql";
const newKeys = sql`('effects.read.own','effects.read.all','effects.grant','effects.configure',
  'effects.correct','effects.revoke','effects.history.read')`;
const playerKeys = sql`('effects.read.own','effects.history.read')`;
const required = [
  "001_initial.sql", "002_game_role_defaults.sql", "003_wiki_search.sql",
  "004_neon_import.sql", "005_rbac_controls.sql", "006_audit_actor.sql", "007_game_turns.sql", "008_game_reports.sql", "009_administration_office.sql", "010_world_analytics.sql", "011_game_orders.sql", "012_reform_evaluation.sql",
];
const protectedTables = [
  "users", "game_roles", "game_permissions", "game_role_permissions",
  "game_user_roles", "game_user_permissions", "categories", "tags", "articles",
  "article_revisions", "game_states", "game_state_members", "game_state_economies",
  "game_audit", "game_audit_system", "game_calendar", "game_turns", "game_state_turn_progress", "game_reports", "game_report_enrollment", "game_report_reviews", "game_metric_visibility", "aliases", "article_links", "article_tags", "game_orders", "game_order_revisions", "game_order_history", "game_verdicts", "game_verdict_revisions", "game_reform_metrics", "game_reform_ranges", "game_reform_criteria_draft", "game_reform_criteria_versions", "game_reform_criteria", "game_reform_results",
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
    const [counts] = await rows<{expected:number;actual:number}>(tx,sql`
      SELECT (SELECT count(*) FROM game_reform_results r JOIN game_verdicts v ON v.id=r.verdict_id AND v.revision=r.verdict_revision
        WHERE r.outcome='GRANTED') AS expected,
        (SELECT count(*) FROM game_effects e JOIN game_effect_revisions m ON m.effect_id=e.id
        JOIN game_reform_results r ON r.verdict_id=m.verdict_id AND r.verdict_revision=m.verdict_revision
        WHERE e.source='REFORM' AND m.version=1 AND m.start_turn IS NULL AND m.end_turn IS NULL AND m.revoked=0
        AND m.metric_id=r.metric_id AND m.magnitude=abs(json_extract(r.result,'$.effect'))
        AND m.units=json_extract(r.result,'$.units') AND m.direction=json_extract(r.result,'$.direction')) AS actual`);
    const [all] = await rows<{count:number}>(tx,sql`SELECT count(*) AS count FROM game_effects`);
    if (counts.expected !== counts.actual || counts.expected !== all.count) throw new Error("Incorrect modifier backfill");
    console.log(`Verified ${counts.actual} legacy modifiers with no activation.`);
    const keys = await rows(tx, sql`SELECT id FROM game_permissions WHERE id IN ${newKeys}`);
    const grants = await rows(tx, sql`SELECT permission_id FROM game_role_permissions WHERE role_id = 'SUPERADMIN' AND permission_id IN ${newKeys}`);
    const players = await rows(tx, sql`SELECT permission_id FROM game_role_permissions WHERE role_id='PLAYER' AND permission_id IN ${playerKeys}`);
    if (keys.length !== 7 || grants.length !== 7 || players.length !== 2) throw new Error("Unexpected modifier permissions");
  }, "read");
  console.log(`Applied or confirmed ${target}. Verified ${protectedTables.length} original tables and foreign keys. No synthetic modifier was created.`);
} catch (error) {
  const known = ["Missing migration prerequisites", "Foreign key verification failed",
    "Unexpected migration applied", "Target migration marker missing",
    "Existing data differs across the migration window", "Incorrect modifier backfill", "Unexpected modifier permissions"];
  const message = error instanceof Error ? error.message : "";
  console.error(known.includes(message) ? message : "Database checks or migration failed. Driver output withheld.");
  process.exitCode = 1;
}
