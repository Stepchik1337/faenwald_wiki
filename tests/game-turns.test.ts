import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";
import { INITIAL_ECONOMY } from "@/domain/economy/constants";

process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows, transaction } = await import("@/server/db");
const { loadAccount } = await import("@/server/accounts");
const { recentAudit } = await import("@/server/game-admin");
const { createState, readState } = await import("@/server/game-states");
const {
  advanceDueTurns,
  manageTurns,
  readStateTurnProgress,
  readTurnClock,
  readTurnOffice,
} = await import("@/server/game-turns");

const admin = randomUUID();
const player = randomUUID();
const hour = 3_600_000;
const start = Date.parse("2030-01-01T00:00:00.000Z");
const at = (hours: number) => () => start + hours * hour;
const date = (hours: number) => new Date(at(hours)()).toISOString();
const input = {
  action: "initialize",
  years: 5,
  hours: 2,
  timeZone: "Europe/Moscow",
  startYear: 1230,
  endsAt: date(2),
  name: "Первый ход",
};
const office = () => readTurnOffice(admin, 0);
async function expected() {
  const { active, settings } = await office();
  return { turnId: active.id, revision: settings.revision };
}
const audit = async () => recentAudit((await loadAccount(admin))!, 0);
const existingTables = [
  "users",
  "game_roles",
  "game_user_roles",
  "game_user_permissions",
  "articles",
  "game_states",
  "game_state_economies",
  "game_audit",
];
let stateId: string;
let beforeMigration: Record<string, unknown[]>;

async function snapshot() {
  const entries = await Promise.all(
    existingTables.map(async (table) => [
      table,
      await rows(
        db,
        sql`SELECT * FROM ${sql.identifier(table)} ORDER BY rowid`,
      ),
    ]),
  );
  return Object.fromEntries(entries);
}

beforeAll(async () => {
  const root = process.cwd();
  const prior = await mkdtemp(join(tmpdir(), "faenwald-f08-"));
  try {
    await cp(join(root, "migrations"), join(prior, "migrations"), {
      recursive: true,
      filter: (file) =>
        !file.endsWith("007_game_turns.sql") &&
        !file.endsWith("008_game_reports.sql") &&
        !file.endsWith("009_administration_office.sql") &&
        !file.endsWith("010_world_analytics.sql") &&
        !file.endsWith("011_game_orders.sql") &&
        !file.endsWith("012_reform_evaluation.sql") &&
        !file.endsWith("013_game_effects.sql"),
    });
    process.chdir(prior);
    await migrateTurso();
  } finally {
    process.chdir(root);
    await rm(prior, { recursive: true, force: true });
  }
  for (const [id, role] of [
    [admin, "SUPERADMIN"],
    [player, "PLAYER"],
  ]) {
    await db.execute(
      sql`INSERT INTO users(id,name,password_hash,email) VALUES(${id},${role},'fixture',${role.toLowerCase() + "@fixture.test"})`,
    );
    await db.execute(sql`INSERT INTO game_user_roles VALUES(${id},${role})`);
  }
  await db.execute(
    sql`INSERT INTO game_user_permissions(user_id,permission_id) VALUES(${player},'reports.read.own')`,
  );
  await db.execute(sql`INSERT INTO articles(id,public_id,draft,published,status,author_id)
    VALUES(${randomUUID()},'LOR-0001','{"title":"Статья"}','{"title":"Статья"}','Published',${admin})`);
  stateId = await createState(player, {
    name: "Сарна",
    shortName: "САР",
    government: "Княжество",
    ruler: "Ада",
    capital: "Сарна",
    description: "",
  });
  await db.execute(sql`UPDATE game_state_economies SET domain=${JSON.stringify({ ...INITIAL_ECONOMY.domain, population: 1000 })},
    vassals=${JSON.stringify(INITIAL_ECONOMY.vassals)},treasury=${JSON.stringify(INITIAL_ECONOMY.treasury)},version=2 WHERE state_id=${stateId}`);
  beforeMigration = await snapshot();
});

it("adds the migration once and preserves existing data and foreign keys", async () => {
  const applied: string[] = [];
  await migrateTurso((name) => applied.push(name));
  await migrateTurso((name) => applied.push(name));
  expect(applied).toEqual([
    "007_game_turns.sql",
    "008_game_reports.sql",
    "009_administration_office.sql",
    "010_world_analytics.sql",
    "011_game_orders.sql",
    "012_reform_evaluation.sql",
    "013_game_effects.sql",
  ]);
  expect(await snapshot()).toEqual(beforeMigration);
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
  expect(
    await transaction((tx) => readStateTurnProgress(tx, stateId), "read"),
  ).toBeNull();
});

it("leaves the calendar empty until explicitly initialized", async () => {
  expect(await readTurnClock()).toBeNull();
  expect(await advanceDueTurns(start)).toBe(0);
  expect((await office()).settings).toBeUndefined();
});

it("denies calendar reads and writes to ordinary players", async () => {
  await expect(readTurnOffice(player, 0)).rejects.toThrow("Доступ");
  await expect(manageTurns(player, input, at(0))).rejects.toThrow("Доступ");
});

it("initializes the calendar once and creates the first active and planned turns", async () => {
  await manageTurns(admin, input, at(0));
  const { settings, active, planned, history } = await office();
  expect(settings).toMatchObject({
    years_per_turn: 5,
    interval_hours: 2,
    time_zone: "Europe/Moscow",
  });
  expect(active).toMatchObject({
    number: 1,
    start_year: 1230,
    end_year: 1235,
    name: "Первый ход",
    starts_at: date(0),
    ends_at: date(2),
  });
  expect(planned).toMatchObject({
    number: 2,
    start_year: 1235,
    end_year: 1240,
    starts_at: date(2),
    ends_at: date(4),
  });
  expect(history).toEqual([]);
  await expect(manageTurns(admin, input, at(0))).rejects.toThrow("Конфликт");
  await expect(
    db.execute(
      sql`UPDATE game_turns SET status='ACTIVE' WHERE id=${planned.id}`,
    ),
  ).rejects.toThrow();
});

it("advances on deadline, preserves identifiers, and ignores concurrent and repeated runs", async () => {
  const before = await office();
  expect(await advanceDueTurns(at(1)())).toBe(0);
  const runs = await Promise.all([
    advanceDueTurns(at(2)()),
    advanceDueTurns(at(2)()),
  ]);
  expect(runs.sort()).toEqual([0, 1]);
  expect(await advanceDueTurns(at(2)())).toBe(0);
  const { active, planned, history } = await office();
  expect(active).toMatchObject({
    id: before.planned.id,
    number: 2,
    start_year: 1235,
    end_year: 1240,
  });
  expect(planned).toMatchObject({
    number: 3,
    start_year: 1240,
    end_year: 1245,
  });
  expect(history).toEqual([
    expect.objectContaining({ id: before.active.id, completed_at: date(2) }),
  ]);
});

it("freezes the deadline on pause and shifts it by the paused duration on resume", async () => {
  await manageTurns(admin, { action: "pause", ...(await expected()) }, at(3));
  expect((await readTurnClock())?.pausedAt).toBe(date(3));
  expect(await advanceDueTurns(at(8)())).toBe(0);
  await manageTurns(admin, { action: "resume", ...(await expected()) }, at(8));
  expect((await office()).active.ends_at).toBe(date(9));
  expect(await advanceDueTurns(at(8)())).toBe(0);
});

it("extends the current turn and updates the next turn without replacing it", async () => {
  const before = await office();
  await manageTurns(
    admin,
    { action: "extend", ...(await expected()), endsAt: date(11) },
    at(8),
  );
  expect((await office()).planned).toMatchObject({
    id: before.planned.id,
    starts_at: date(11),
    ends_at: date(13),
  });
  expect(await advanceDueTurns(at(9)())).toBe(0);
});

it("updates the schedule and requires confirmation and a current revision for a forced advance", async () => {
  const stale = await expected();
  await manageTurns(
    admin,
    {
      action: "schedule",
      ...stale,
      years: 7,
      hours: 3,
      timeZone: "UTC",
      name: "Третий",
    },
    at(9),
  );
  await expect(
    manageTurns(admin, { action: "force", ...stale, confirmed: true }, at(9)),
  ).rejects.toThrow("Конфликт");
  const current = await expected();
  await expect(
    manageTurns(admin, { action: "force", ...current }, at(9)),
  ).rejects.toThrow();
  const adminAdvance = () =>
    manageTurns(admin, { action: "force", ...current, confirmed: true }, at(9));
  const results = await Promise.allSettled([adminAdvance(), adminAdvance()]);
  expect(results.map((result) => result.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  expect((await office()).active).toMatchObject({
    number: 3,
    name: "Третий",
    start_year: 1240,
    end_year: 1247,
    starts_at: date(9),
    ends_at: date(12),
  });
});

it("recovers missed deadlines in order and records actual completion separately", async () => {
  expect(await advanceDueTurns(at(19)())).toBe(3);
  const { history, active } = await office();
  expect(
    history.slice(0, 3).map((t) => [t.number, t.ends_at, t.completed_at]),
  ).toEqual([
    [5, date(18), date(19)],
    [4, date(15), date(19)],
    [3, date(12), date(19)],
  ]);
  expect(active).toMatchObject({
    number: 6,
    starts_at: date(18),
    ends_at: date(21),
    start_year: 1261,
    end_year: 1268,
  });
});

it("filters administrative events and records system events without a user account", async () => {
  const events = await audit();
  for (const action of [
    "create",
    "start",
    "complete",
    "pause",
    "resume",
    "extend",
    "schedule.update",
    "force_advance",
  ]) {
    expect(events).toContainEqual(
      expect.objectContaining({ action: "turn." + action, actor_id: admin }),
    );
  }
  const complete = await recentAudit((await loadAccount(admin))!, 0, {
    action: "turn.complete",
  });
  expect(complete.filter((event) => event.actor_id === null)).toHaveLength(4);
  expect(new Set(complete.map((event) => event.object_id)).size).toBe(
    complete.length,
  );
  const checks = await audit();
  await advanceDueTurns(at(19)());
  expect(await audit()).toEqual(checks);
});

it("preserves economy drafts and does not invent country progress", async () => {
  expect(
    await rows(db, sql`SELECT * FROM game_state_economies ORDER BY rowid`),
  ).toEqual(beforeMigration.game_state_economies);
  const state = await readState(stateId, await loadAccount(player));
  expect(state?.economy?.domain.population).toBe(1000);
  expect(
    await transaction((tx) => readStateTurnProgress(tx, stateId), "read"),
  ).toBeNull();
});
