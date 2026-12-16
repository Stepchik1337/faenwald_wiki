import { randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";
import { calculateEffect } from "@/domain/reforms";
import { migrateTurso } from "../scripts/turso-migrations";

process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("@/server/db");
const { changeOrder, readOrder } = await import("@/server/game-orders");
const { inbox } = await import("@/server/notifications");
const { changeReformSettings, readReformGuide } =
  await import("@/server/reforms");
const { changeEffect, listEffects, readEffectHistory, modifiersForTurn } =
  await import("@/server/game-effects");
const { transaction } = await import("@/server/db");
const { createState } = await import("@/server/game-states");
const { manageTurns, advanceDueTurns } = await import("@/server/game-turns");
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
  expect(await listEffects(outsider, state, {})).toBeNull();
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
  const effects = (await listEffects(owner, state, {}))?.entries;
  expect(effects).toHaveLength(1);
  expect(effects?.[0]).toMatchObject({
    magnitude: 4.5,
    direction: "DECREASE",
    status: "PENDING",
    version: 1,
  });
  expect(
    (await readOrder(owner, order, state))?.verdicts[0].reform,
  ).toMatchObject({
    effect: -4.5,
    max: 5,
    criteriaVersion: 3,
    criteria,
  });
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
  const reject = {
    action: "correct",
    version: 4,
    body: "Отклонено",
    confirmed: true,
    evaluation: { outcome: "REJECTED", category: "small" },
  };
  await expect(changeOrder(judge, state, order, reject)).rejects.toMatchObject({
    status: 403,
  });
  await db.execute(
    sql`INSERT INTO game_user_permissions(user_id,permission_id) VALUES(${judge},'effects.correct')`,
  );
  await changeOrder(judge, state, order, {
    ...reject,
    effectCorrectionReason: "Исправление оценки.",
  });
  expect(
    (await listEffects(owner, state, { status: "ACTIVE" }))?.entries,
  ).toEqual([]);
  expect((await listEffects(owner, state, {}))?.entries[0]).toMatchObject({
    effect_id: effects?.[0].effect_id,
    status: "REVOKED",
    version: 2,
  });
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

it("assigns and schedules independent modifiers, preserving past turns after an extension or revocation", async () => {
  const [id, permanent, pendingOrder] = Array.from({ length: 3 }, randomUUID);
  const grant = {
    action: "grant",
    id,
    stateId: state,
    metricId,
    name: "Ручной временный эффект",
    description: "Изолированная база",
    magnitude: 2,
    direction: "DECREASE",
    timing: { kind: "temporary", start: 2, duration: 3 },
    reason: "Проверка календаря",
  };
  await expect(changeEffect(owner, grant)).rejects.toMatchObject({
    status: 403,
  });
  expect(await changeEffect(admin, grant)).toEqual({ id, version: 1 });
  expect(await changeEffect(admin, grant)).toEqual({ id, version: 1 });
  await expect(
    changeEffect(admin, { ...grant, magnitude: 3 }),
  ).rejects.toMatchObject({ status: 409 });
  await changeEffect(admin, {
    ...grant,
    id: permanent,
    name: "Постоянный эффект",
    timing: { kind: "permanent", start: 1 },
  });
  expect(await readEffectHistory(outsider, id)).toBeNull();
  const active = (turn: number) =>
    transaction((tx) => modifiersForTurn(tx, { stateId: state, turn }), "read");
  expect(
    (await listEffects(owner, state, { status: "PLANNED" }))?.entries.map(
      (item) => item.effect_id,
    ),
  ).toEqual([id]);
  expect((await active(1)).map((item) => item.effect_id)).toEqual([permanent]);
  for (const turn of [2, 3, 4])
    expect((await active(turn)).map((item) => item.effect_id)).toEqual(
      expect.arrayContaining([id, permanent]),
    );
  expect((await active(5)).map((item) => item.effect_id)).toEqual([permanent]);
  expect(await advanceDueTurns(start + 2 * 48 * 3_600_000)).toBe(2);
  expect(await advanceDueTurns(start + 2 * 48 * 3_600_000)).toBe(0);
  await changeEffect(admin, {
    action: "configure",
    id,
    version: 1,
    name: grant.name,
    description: grant.description,
    timing: { kind: "temporary", start: 2, duration: 4 },
    reason: "Уточнить последний ход",
  });
  expect(
    (await active(2)).find((item) => item.effect_id === id)?.end_turn,
  ).toBe(4);
  expect(
    (await active(3)).find((item) => item.effect_id === id)?.end_turn,
  ).toBe(5);
  expect(
    (await active(3)).filter((item) => item.metric_id === metricId),
  ).toHaveLength(2);
  await changeEffect(admin, {
    action: "revoke",
    id,
    version: 2,
    reason: "Завершить действие",
    confirmed: true,
  });
  expect((await active(3)).map((item) => item.effect_id)).toEqual([permanent]);
  expect(
    await rows(
      db,
      sql`SELECT kind FROM game_notifications WHERE recipient=${owner} AND source=${id} ORDER BY version`,
    ),
  ).toEqual([{ kind: "grant" }, { kind: "effect" }, { kind: "revoke" }]);
  expect((await inbox(owner, { kind: "revoke", state })).items[0].href).toBe(
    "/states/" + state + "/effects",
  );
  expect((await active(2)).map((item) => item.effect_id)).toContain(id);
  expect((await active(40)).map((item) => item.effect_id)).toEqual([permanent]);
  expect(
    (await readEffectHistory(owner, id))?.map((item) => item.reason),
  ).toEqual([
    "Завершить действие",
    "Уточнить последний ход",
    "Проверка календаря",
  ]);
  await changeReformSettings(admin, { ...metric, version: 2 });
  await changeOrder(owner, state, pendingOrder, {
    action: "submit",
    turn,
    title: "Эффект без срока",
    body: "Описание",
  });
  await changeOrder(judge, state, pendingOrder, {
    action: "review",
    version: 1,
  });
  const approval = {
    action: "publish",
    version: 2,
    body: "Одобрено",
    confirmed: true,
    evaluation: {
      outcome: "GRANTED",
      category: "small",
      metricId,
      score: 90,
      metricVersion: 3,
      criteriaVersion: 4,
    },
  };
  const modifier = {
    name: "Будущая реформа",
    description: "Условия",
    timing: { kind: "temporary", start: 4, duration: 2 },
  };
  await expect(
    changeOrder(judge, state, pendingOrder, { ...approval, modifier }),
  ).rejects.toMatchObject({ status: 403 });
  await changeOrder(judge, state, pendingOrder, approval);
  const pending = (await listEffects(owner, state, { q: "Эффект без срока" }))
    ?.entries[0];
  expect(pending).toMatchObject({ status: "PENDING", received_turn: 3 });
  expect((await active(4)).map((item) => item.effect_id)).not.toContain(
    pending?.effect_id,
  );
  await changeEffect(admin, {
    action: "configure",
    id: pending?.effect_id,
    version: 1,
    ...modifier,
    reason: "Подтверждён срок",
  });
  expect((await active(4)).map((item) => item.effect_id)).toContain(
    pending?.effect_id,
  );
  expect((await active(5)).map((item) => item.effect_id)).toContain(
    pending?.effect_id,
  );
  expect((await active(6)).map((item) => item.effect_id)).not.toContain(
    pending?.effect_id,
  );
  const exactCorrection = {
    ...approval,
    action: "correct",
    version: 3,
    evaluation: { ...approval.evaluation, score: 100 },
  };
  await expect(
    changeOrder(judge, state, pendingOrder, exactCorrection),
  ).rejects.toMatchObject({ status: 400 });
  await changeOrder(judge, state, pendingOrder, {
    ...exactCorrection,
    effectCorrectionReason: "Исправление величины.",
  });
  expect(
    (await listEffects(owner, state, { q: "Будущая реформа" }))?.entries[0],
  ).toMatchObject({
    effect_id: pending?.effect_id,
    magnitude: 5,
    start_turn: 4,
    end_turn: 5,
    version: 3,
  });
  const corrected = (await readOrder(owner, pendingOrder, state))?.verdicts;
  expect(corrected?.map((item) => item.reform)).toEqual([
    expect.objectContaining({ effect: -5 }),
    expect.objectContaining({ effect: -4.5 }),
  ]);
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
});
