import { randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";
import { calculateEffect } from "@/domain/reforms";
import { migrateTurso } from "../scripts/turso-migrations";

process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("@/server/db");
const { changeOrder, readOrder } = await import("@/server/game-orders");
const { changeReformSettings, readReformGuide, stateReformEffects } =
  await import("@/server/reforms");
const { createState } = await import("@/server/game-states");
const { manageTurns } = await import("@/server/game-turns");
const [admin, owner, judge, outsider, metricId] = Array.from(
  { length: 5 },
  randomUUID,
);
const start = Date.parse("2035-01-01T00:00:00Z");
let state: string;
let turn: string;
const metric = {
  action: "metric",
  id: metricId,
  version: 0,
  name: "Локальный тестовый показатель",
  description: "Тест",
  group: "Тест",
  units: "POINTS",
  direction: "DECREASE",
  position: 0,
  dimension: "",
  binding: null,
  active: true,
  ranges: {
    small: { min: 1, max: 5, enabled: true },
    medium: { min: 3, max: 10, enabled: true },
    large: { min: 5, max: 20, enabled: true },
  },
};
const criteria = [
  {
    id: randomUUID(),
    name: "Тестовый критерий",
    description: "Изолированная база",
    points: 100,
    position: 0,
    active: true,
  },
];

beforeAll(async () => {
  await migrateTurso();
  for (const [id, role, login] of [
    [admin, "SUPERADMIN", "ordinary"],
    [owner, "PLAYER", "owner"],
    [judge, "JUDGE", "judge"],
    [outsider, "PLAYER", "stranger"],
  ]) {
    await db.execute(
      sql`INSERT INTO users(id,name,login,password_hash) VALUES(${id},${login},${login},'fixture')`,
    );
    await db.execute(sql`INSERT INTO game_user_roles VALUES(${id},${role})`);
  }
  for (const permission of [
    "orders.read.all",
    "orders.review",
    "verdicts.publish",
    "verdicts.correct",
    "reforms.evaluate",
  ])
    await db.execute(
      sql`INSERT INTO game_user_permissions(user_id,permission_id) VALUES(${judge},${permission})`,
    );
  await manageTurns(
    admin,
    {
      action: "initialize",
      years: 5,
      hours: 48,
      timeZone: "UTC",
      startYear: 1200,
      endsAt: new Date(start + 48 * 3_600_000).toISOString(),
    },
    () => start,
  );
  turn = (
    await rows<{ id: string }>(
      db,
      sql`SELECT id FROM game_turns WHERE status='ACTIVE'`,
    )
  )[0].id;
  state = await createState(owner, {
    name: "Княжество",
    shortName: "Княжество",
    government: "Княжество",
    ruler: "Ада",
    capital: "Марк",
    description: "",
  });
});

it("uses the share of the maximum with a lower bound and applies direction afterwards", () => {
  expect(calculateEffect(90, 1, 5, "INCREASE")).toBe(4.5);
  expect(calculateEffect(75, 3, 10, "INCREASE")).toBe(7.5);
  expect(calculateEffect(100, 5, 20, "INCREASE")).toBe(20);
  expect(calculateEffect(10, 5, 20, "INCREASE")).toBe(5);
  expect(calculateEffect(90, 2, 10, "DECREASE")).toBe(-9);
  expect(calculateEffect(0, 0, 10, "DECREASE")).toBe(0);
});

it("version-controls settings and publishes only one current effect atomically with a verdict", async () => {
  await expect(changeReformSettings(judge, metric)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    changeReformSettings(admin, {
      ...metric,
      ranges: { ...metric.ranges, small: { min: 10, max: 5, enabled: true } },
    }),
  ).rejects.toThrow();
  expect(await changeReformSettings(admin, metric)).toEqual({
    id: metricId,
    version: 1,
  });
  await expect(
    changeReformSettings(admin, {
      action: "publishCriteria",
      version: 1,
      criteria: [{ ...criteria[0], points: 99 }],
    }),
  ).rejects.toMatchObject({ status: 400 });
  await changeReformSettings(admin, {
    action: "saveCriteria",
    version: 1,
    criteria,
  });
  expect((await readReformGuide(owner))?.criteria).toBeNull();
  await changeReformSettings(admin, {
    action: "publishCriteria",
    version: 2,
    criteria,
  });
  expect((await readReformGuide(owner))?.criteria?.version).toBe(3);
  expect((await readReformGuide(owner))?.metrics[0].ranges.large?.max).toBe(20);
  const oldEconomy = await rows(
    db,
    sql`SELECT * FROM game_state_economies WHERE state_id=${state}`,
  );
  const order = randomUUID();
  await changeOrder(owner, state, order, {
    action: "submit",
    turn,
    title: "Реформа",
    body: "Описание",
  });
  await changeOrder(judge, state, order, { action: "review", version: 1 });
  const approval = {
    action: "publish",
    version: 2,
    body: "Вердикт",
    confirmed: true,
    evaluation: {
      outcome: "GRANTED",
      category: "small",
      metricId,
      score: 90,
      metricVersion: 1,
      criteriaVersion: 3,
    },
  };
  for (const score of [-1, 101])
    await expect(
      changeOrder(judge, state, order, {
        ...approval,
        evaluation: { ...approval.evaluation, score },
      }),
    ).rejects.toThrow();
  await expect(
    changeOrder(judge, state, order, {
      ...approval,
      evaluation: { ...approval.evaluation, criteriaVersion: 2 },
    }),
  ).rejects.toMatchObject({ status: 409 });
  expect((await readOrder(owner, order, state))?.verdicts).toEqual([]);
  expect(
    await rows(db, sql`SELECT id FROM game_verdicts WHERE order_id=${order}`),
  ).toEqual([]);
  await changeOrder(judge, state, order, approval);
  await expect(
    changeOrder(judge, state, order, approval),
  ).rejects.toMatchObject({ status: 409 });
  expect(
    (await readOrder(owner, order, state))?.verdicts[0].reform,
  ).toMatchObject({
    effect: -4.5,
    min: 1,
    max: 5,
    score: 90,
    criteriaVersion: 3,
  });
  expect(await readOrder(outsider, order, state)).toBeNull();
  expect(await stateReformEffects(outsider, state, 1)).toBeNull();
  await changeReformSettings(admin, {
    ...metric,
    version: 1,
    ranges: { ...metric.ranges, small: { min: 5, max: 20, enabled: false } },
  });
  await changeReformSettings(admin, {
    action: "publishCriteria",
    version: 3,
    criteria: [{ ...criteria[0], name: "Обновлённый критерий" }],
  });
  await changeOrder(judge, state, order, {
    action: "correct",
    version: 3,
    body: "Исправление текста",
    confirmed: true,
  });
  expect((await stateReformEffects(owner, state, 1))?.effects).toHaveLength(1);
  expect(
    (await stateReformEffects(owner, state, 1))?.effects[0].result,
  ).toMatchObject({ effect: -4.5, max: 5, criteriaVersion: 3, criteria });
  expect((await readOrder(owner, order, state))?.verdicts).toHaveLength(2);
  await expect(
    changeOrder(judge, state, order, {
      ...approval,
      action: "correct",
      version: 4,
      evaluation: {
        ...approval.evaluation,
        metricVersion: 2,
        criteriaVersion: 4,
      },
    }),
  ).rejects.toMatchObject({ status: 409 });
  await changeOrder(judge, state, order, {
    action: "correct",
    version: 4,
    body: "Отклонено",
    confirmed: true,
    evaluation: { outcome: "REJECTED", category: "small" },
  });
  expect((await stateReformEffects(owner, state, 1))?.effects).toEqual([]);
  expect((await readOrder(owner, order, state))?.verdicts[0].reform).toEqual({
    outcome: "REJECTED",
    category: "small",
  });
  expect(
    await rows(
      db,
      sql`SELECT * FROM game_state_economies WHERE state_id=${state}`,
    ),
  ).toEqual(oldEconomy);
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
});
