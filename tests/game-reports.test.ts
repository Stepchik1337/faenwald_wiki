import { randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";

process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("@/server/db");
const { loadAccount } = await import("@/server/accounts");
const {
  createState,
  setStateStatus,
  saveEconomy,
  readState,
  manageMembership,
} = await import("@/server/game-states");
const { changeReport, readReport, readReportHistory, readReportingOffice } =
  await import("@/server/game-reports");
const { manageTurns, advanceDueTurns, readTurnOffice } =
  await import("@/server/game-turns");
const { recentAudit } = await import("@/server/game-admin");
const { newStateEconomy } = await import("@/domain/game-states");

const admin = randomUUID(),
  player = randomUUID(),
  manager = randomUUID(),
  stranger = randomUUID();
const hour = 3600000;
const clock = Date.parse("2035-01-01T00:00:00Z");
let state: string;
const turn = async () => (await readTurnOffice(admin, 0)).active.id;
const create = (turnId: string) =>
  changeReport(player, state, { action: "create", turnId });

beforeAll(async () => {
  await migrateTurso();
  for (const [id, login, role] of [
    [admin, "ordinary", "SUPERADMIN"],
    [player, "owner", "PLAYER"],
    [manager, "manager", "PLAYER"],
    [stranger, "stranger", "PLAYER"],
  ]) {
    await db.execute(
      sql`INSERT INTO users(id,login,name,password_hash) VALUES(${id},${login},${login},'test')`,
    );
    await db.execute(sql`INSERT INTO game_user_roles VALUES(${id},${role})`);
  }
  state = await createState(player, {
    name: "Ольховый Берег",
    shortName: "Берег",
    government: "Княжество",
    ruler: "Альда",
    capital: "Берег",
    description: "",
  });
  await setStateStatus(admin, state, "ACTIVE");
  await manageMembership(admin, state, "manager", "grant");
  const input = newStateEconomy();
  input.domain.population = 100;
  input.domain.growth = 0.1;
  input.treasury.opening = 40;
  await saveEconomy(player, state, 1, input);
  await manageTurns(
    admin,
    {
      action: "initialize",
      timeZone: "UTC",
      startYear: 1230,
      years: 5,
      hours: 2,
      endsAt: new Date(clock + hour).toISOString(),
    },
    () => clock,
  );
});

it("creates a unique draft, protects its baseline and restores temporarily invalid entries", async () => {
  const turnId = await turn();
  const created = await create(turnId);
  if (!("id" in created)) throw new Error();
  expect(await create(turnId)).toMatchObject({ id: created.id, version: 1 });
  const input = structuredClone(created.report_input);
  input.domain.population = 200;
  input.treasury.opening = 100;
  input.treasury.receipts.push({ name: "", amount: 0 });
  const draft = await changeReport(player, state, {
    action: "save",
    turnId,
    version: 1,
    input,
  });
  expect(draft).toMatchObject({
    version: 2,
    report_input: { domain: { population: 100 }, treasury: { opening: 40 } },
  });
  expect((await readReport(manager, state, turnId))?.report).toEqual(draft);
  expect(await readReport(stranger, state, turnId)).toBeNull();
  await expect(
    changeReport(stranger, state, { action: "create", turnId }),
  ).rejects.toThrow("Доступ");
  await expect(
    changeReport(player, state, {
      action: "submit",
      turnId,
      version: 2,
      input,
      confirmed: true,
    }),
  ).rejects.toThrow("название");
  await expect(saveEconomy(player, state, 2, input)).rejects.toThrow("отчёт");
});

it("rejects future and out-of-sequence drafts and completes the missed turn once across two managers", async () => {
  const first = await turn();
  const planned = (await readTurnOffice(admin, 0)).planned.id;
  await expect(create(planned)).rejects.toThrow("Конфликт");
  await advanceDueTurns(clock + hour);
  const next = await turn();
  await expect(create(next)).rejects.toThrow("Конфликт");
  const report = (await readReport(player, state, first))!.report;
  const input = structuredClone(report.report_input);
  input.treasury.receipts = [];
  input.treasury.expenses = [{ name: "Ремонт", amount: 120 }];
  const submit = {
    action: "submit",
    turnId: first,
    version: report.version,
    input,
    confirmed: true,
  };
  const [a, b] = await Promise.all([
    changeReport(player, state, submit),
    changeReport(manager, state, submit),
  ]);
  expect(a).toEqual(b);
  expect(a).toMatchObject({
    status: "COMPLETED",
    report_final: {
      domain: { population: 110 },
      treasury: { opening: -60, expenses: [] },
    },
  });
  const audit = await recentAudit((await loadAccount(admin))!, 0, {
    action: "report.submit",
  });
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({
    report_turn: 1,
    state_name: "Ольховый Берег",
  });
  const progress = await rows(
    db,
    sql`SELECT last_completed_turn_id FROM game_state_turn_progress WHERE state_id=${state}`,
  );
  expect(progress).toEqual([{ last_completed_turn_id: first }]);
});

it("carries population and deficit into the next turn and preserves saved historical results", async () => {
  const next = await turn();
  const draft = await create(next);
  if (!("id" in draft)) throw new Error();
  expect(draft).toMatchObject({
    report_input: {
      domain: { population: 110 },
      treasury: { opening: -60, expenses: [] },
    },
  });
  await changeReport(player, state, {
    action: "submit",
    turnId: next,
    version: draft.version,
    input: draft.report_input,
    confirmed: true,
  });
  const history = await readReportHistory(player, state, 0, [1, 2]);
  expect(
    history?.compared.map((entry) => [entry.population, entry.treasury]),
  ).toEqual([
    [110, -60],
    [121, -38],
  ]);
  expect(
    (await readState(state, await loadAccount(player)))?.economy?.domain
      .population,
  ).toBe(121);
  await expect(
    db.execute(sql`UPDATE game_reports SET version=42 WHERE id=${draft.id}`),
  ).rejects.toThrow();
  expect(
    (await readReportingOffice(admin, "complete", 0)).result,
  ).toMatchObject([{ state_id: state, latest: 2, status: "complete" }]);
  await expect(readReportingOffice(player, "", 0)).rejects.toThrow("Доступ");
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
  expect(
    await recentAudit((await loadAccount(admin))!, 0, {
      action: "report.create",
    }),
  ).toHaveLength(2);
});

it("recomputes stale drafts and freezes turn-specific effects without repeating them in statistics", async () => {
  const { changeEffect } = await import("@/server/game-effects");
  const { modifierContext, saveModifierRule } =
    await import("@/server/economy-modifiers");
  const { readWorldAnalytics } = await import("@/server/world-analytics");
  const { transaction } = await import("@/server/db");
  const { changeReformSettings } = await import("@/server/reforms");
  const metricId = randomUUID();
  await changeReformSettings(admin, {
    action: "metric",
    id: metricId,
    version: 0,
    name: "Темп роста",
    dimension: "",
    group: "Демография",
    units: "POINTS",
    direction: "INCREASE",
    position: 0,
    description: "",
    binding: null,
    active: true,
    ranges: { small: null, medium: null, large: null },
  });
  const thirdTime = clock + 3 * hour;
  await advanceDueTurns(thirdTime);
  const third = await turn();
  const draft = await create(third);
  if (!("id" in draft)) throw new Error();
  const binding = {
    metricId,
    expectedVersion: 0,
    enabled: true,
    target: "domain",
    field: "growth",
    operation: "POINTS",
    min: null,
    max: null,
  };
  await expect(saveModifierRule(player, binding)).rejects.toMatchObject({
    status: 403,
  });
  await saveModifierRule(admin, binding);
  const id = randomUUID();
  await changeEffect(admin, {
    action: "grant",
    id,
    stateId: state,
    metricId,
    name: "Плодородный год",
    description: "",
    magnitude: 5,
    direction: "INCREASE",
    timing: { kind: "temporary", start: 3, duration: 1 },
    reason: "Тест",
  });
  const live = (await readReport(player, state, third))!.modifiers;
  expect(live.effects).toMatchObject([{ id, signed: 5, rule: { version: 1 } }]);
  expect(draft.modifier_revision).toBeNull();
  const submit = {
    action: "submit",
    turnId: third,
    version: draft.version,
    input: draft.report_input,
    confirmed: true,
  };
  await expect(changeReport(player, state, submit)).rejects.toMatchObject({
    status: 409,
  });
  await expect(
    changeReport(player, state, { ...submit, effects: live.effects }),
  ).rejects.toThrow();
  await expect(
    changeReport(player, state, {
      ...submit,
      modifierRevision: "0".repeat(64),
    }),
  ).rejects.toMatchObject({ status: 409 });
  await advanceDueTurns(thirdTime + 2 * hour);
  await saveModifierRule(admin, {
    ...binding,
    expectedVersion: 1,
    enabled: false,
  });
  const load = (number: number) =>
    transaction((tx) => modifierContext(tx, state, number), "read");
  expect((await load(2)).effects).toEqual([]);
  expect((await load(4)).effects).toEqual([]);
  expect((await load(3)).revision).toBe(live.revision);
  const done = await changeReport(player, state, {
    ...submit,
    modifierRevision: live.revision,
  });
  expect(done).toMatchObject({
    report_final: { domain: { population: 139, growth: 0.1 } },
    report_result: {
      modifiers: {
        context: { turn: 3 },
        changes: [{ field: "growth", base: 0.1 }],
      },
    },
  });
  await changeEffect(admin, {
    action: "correct",
    id,
    version: 1,
    metricId,
    name: "Исправленное плодородие",
    description: "",
    magnitude: 7,
    direction: "INCREASE",
    reason: "Поздняя правка",
    confirmed: true,
  });
  const saved = (await readReport(player, state, third))!.report;
  expect(saved).toEqual(done);
  const ranking = await readWorldAnalytics(admin, {
    metric: "population",
    turn: third,
  });
  expect(ranking.list).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: state, value: 139 }),
    ]),
  );
  expect(JSON.stringify(ranking)).not.toContain("Плодородный год");
});
