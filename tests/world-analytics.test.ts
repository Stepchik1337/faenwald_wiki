import { randomUUID } from "node:crypto";
import { beforeAll, expect, it, vi } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";

vi.mock("@/server/auth", () => ({ currentAccount: async () => null }));
process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, rows, sql } = await import("@/server/db");
const { loadAccount } = await import("@/server/accounts");
const { recentAudit } = await import("@/server/game-admin");
const { createState, saveEconomy, setStateStatus } =
  await import("@/server/game-states");
const { newStateEconomy } = await import("@/domain/game-states");
const { manageTurns, advanceDueTurns, readTurnOffice } =
  await import("@/server/game-turns");
const { changeReport } = await import("@/server/game-reports");
const {
  readWorldAnalytics,
  readWorldPositions,
  readAnalyticsSettings,
  updateMetricVisibility,
} = await import("@/server/world-analytics");
const { GET } = await import("@/app/api/analytics/route");

const ordinary = randomUUID(),
  player = randomUUID(),
  judge = randomUUID();
const start = Date.parse("2035-01-01T00:00:00Z");
let a: string,
  b: string,
  c: string,
  d: string,
  hidden: string,
  first: string,
  second: string,
  future: string;

async function state(name: string, population: number, opening: number) {
  const id = await createState(player, {
    name,
    shortName: name,
    government: "Княжество",
    ruler: "Ада",
    capital: name,
    description: "",
  });
  const input = newStateEconomy();
  input.domain.population = population;
  input.treasury.opening = opening;
  await saveEconomy(player, id, 1, input);
  await setStateStatus(ordinary, id, "ACTIVE");
  return id;
}
async function submit(id: string, turnId: string, expense = 0) {
  const draft = await changeReport(player, id, { action: "create", turnId });
  if (!("id" in draft)) throw new Error();
  const input = structuredClone(draft.report_input);
  if (expense) input.treasury.expenses = [{ name: "Расход", amount: expense }];
  await changeReport(player, id, {
    action: "submit",
    turnId,
    version: draft.version,
    input,
    confirmed: true,
  });
}

beforeAll(async () => {
  await migrateTurso();
  for (const [id, login, role] of [
    [ordinary, "ordinary", "SUPERADMIN"],
    [player, "alder", "PLAYER"],
    [judge, "judge", "JUDGE"],
  ]) {
    await db.execute(
      sql`INSERT INTO users(id,login,name,password_hash) VALUES(${id},${login},${login},'fixture')`,
    );
    await db.execute(
      sql`INSERT INTO game_user_roles (user_id,role_id) VALUES(${id},${role})`,
    );
  }
  a = await state("Верхняя Сарна", 100, 10);
  b = await state("Ольховый Берег", 100, 20);
  c = await state("Вольные земли", 200, 300);
  d = await state("Лесная марка", 50, 40);
  hidden = await state("Закрытая область", 1234567, 1234567);
  await manageTurns(
    ordinary,
    {
      action: "initialize",
      years: 5,
      hours: 2,
      timeZone: "UTC",
      startYear: 1200,
      endsAt: new Date(start + 3600000).toISOString(),
    },
    () => start,
  );
  first = (await readTurnOffice(ordinary, 0)).active.id;
  await submit(a, first, 100);
  await submit(b, first);
  await submit(hidden, first);
  await changeReport(player, d, { action: "create", turnId: first });
  await setStateStatus(ordinary, hidden, "ARCHIVED");
  await advanceDueTurns(start + 3600000);
  const office = await readTurnOffice(ordinary, 0);
  second = office.active.id;
  future = office.planned.id;
  await submit(a, second);
});

it("ranks only available completed snapshots with ties, deficits and null entries", async () => {
  const rank = await readWorldAnalytics(ordinary, {
    turn: first,
    metric: "population",
    focus: a,
    history: a,
  });
  expect(rank.focus).toBe(a);
  expect(rank).toMatchObject({
    sample: 2,
    eligible: 4,
    totals: { population: 200 },
  });
  expect(
    rank.list
      .filter((item) => item.rank !== null)
      .map((item) => [item.rank, item.value]),
  ).toEqual([
    [1, 100],
    [1, 100],
  ]);
  expect(rank.list.find((item) => item.id === d)).toMatchObject({
    rank: null,
    value: null,
  });
  const cash = await readWorldAnalytics(ordinary, {
    turn: first,
    metric: "treasury",
    order: "low",
    q: "ВЕРХНЯЯ",
  });
  expect(cash.list).toMatchObject([{ id: a, rank: 2, value: -70 }]);
  expect(
    (await readWorldAnalytics(ordinary, { turn: future })).selected,
  ).toBeNull();
  expect(
    (await readWorldPositions(ordinary, a, first))?.values.map(
      (item) => item.metric,
    ),
  ).toEqual(["population", "treasury", "taxes", "technology"]);
});

it("compares the same turn, masks archived states and updates historical completeness after late filing", async () => {
  const compared = await readWorldAnalytics(ordinary, {
    turn: second,
    metric: "population",
    compare: [a, b, hidden],
    history: a,
  });
  expect(compared.comparison.map((row) => row.id).sort()).toEqual(
    [a, b].sort(),
  );
  expect(
    compared.comparison.find((row) => row.id === b)?.values.population,
  ).toBeNull();
  expect(
    compared.history.map((point) => [point.turn, point.rank, point.sample]),
  ).toEqual([
    [1, 1, 2],
    [2, 1, 1],
  ]);
  expect(
    compared.world.map((point) => [point.turn, point.value, point.sample]),
  ).toEqual([
    [1, 200, 2],
    [2, 100, 1],
  ]);
  expect(compared.trends.some((point) => point.id === hidden)).toBe(false);
  await submit(c, first);
  const late = await readWorldAnalytics(ordinary, {
    turn: first,
    metric: "population",
    history: a,
  });
  expect(late).toMatchObject({ sample: 3, totals: { population: 400 } });
  expect(
    late.list.filter((item) => item.rank !== null).map((item) => item.rank),
  ).toEqual([1, 2, 2]);
  expect(late.history.map((point) => point.rank)).toEqual([2]);
});

it("filters permissions before projection for rankings, totals, graphs and API", async () => {
  expect(await readAnalyticsSettings(judge)).toBeNull();
  expect(
    (await readWorldAnalytics(judge, { turn: first, metric: "treasury" }))
      .visible,
  ).toEqual([]);
  expect(await readWorldPositions(player, a, first)).toBeNull();
  await expect(
    updateMetricVisibility(judge, {
      metric: "population",
      visibility: "PUBLIC",
      revision: 0,
      confirmed: true,
    }),
  ).rejects.toThrow("Доступ");
  await expect(
    updateMetricVisibility(ordinary, {
      metric: "population",
      visibility: "PUBLIC",
      revision: 0,
      confirmed: false,
    }),
  ).rejects.toThrow("Подтвердите");
  await updateMetricVisibility(ordinary, {
    metric: "population",
    visibility: "PUBLIC",
    revision: 0,
    confirmed: true,
  });
  await updateMetricVisibility(ordinary, {
    metric: "treasury",
    visibility: "PLAYER",
    revision: 0,
    confirmed: true,
  });
  const publicView = await readWorldAnalytics(null, {
    turn: first,
    metric: "treasury",
    compare: [a, b],
    history: a,
  });
  expect(publicView).toMatchObject({
    visible: ["population"],
    metric: null,
    list: [],
    history: [],
    trends: [],
    totals: { population: 400 },
  });
  expect(publicView.totals).not.toHaveProperty("treasury");
  expect(
    publicView.comparison.every(
      (item) => !Object.hasOwn(item.values, "treasury"),
    ),
  ).toBe(true);
  const response = await GET(
    new Request(
      `https://test.invalid/api/analytics?turn=${first}&metric=treasury&compare=${a}&compare=${b}&history=${a}`,
    ),
  );
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual(publicView);
  const playerView = await readWorldAnalytics(player, {
    turn: first,
    metric: "treasury",
    history: a,
    focus: a,
  });
  expect(playerView.list.find((item) => item.id === a)).toMatchObject({
    mine: 1,
    value: -70,
  });
  expect(JSON.stringify(playerView)).not.toContain("1234567");
  await expect(
    updateMetricVisibility(ordinary, {
      metric: "treasury",
      visibility: "OFF",
      revision: 0,
      confirmed: false,
    }),
  ).rejects.toThrow("Конфликт");
  await updateMetricVisibility(ordinary, {
    metric: "treasury",
    visibility: "OFF",
    revision: 1,
    confirmed: false,
  });
  expect(
    (await readWorldAnalytics(ordinary, { turn: first, metric: "treasury" }))
      .metric,
  ).toBeNull();
  expect(
    await recentAudit((await loadAccount(ordinary))!, 0, {
      action: "analytics.visibility",
    }),
  ).toHaveLength(3);
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
});

it("suppresses combinations that reconstruct a closed population component or financial total", async () => {
  for (const metric of ["domainPopulation", "income", "expenses"])
    await updateMetricVisibility(ordinary, {
      metric,
      visibility: "PUBLIC",
      revision: 0,
      confirmed: true,
    });
  const data = await readWorldAnalytics(null, {
    turn: first,
    metric: "domainPopulation",
    compare: [a, b],
    history: a,
  });
  expect(data.visible).toEqual(["population", "income"]);
  expect(data).toMatchObject({
    metric: null,
    list: [],
    history: [],
    totals: { population: 400 },
  });
  expect(data.totals).not.toHaveProperty("domainPopulation");
  expect(
    data.comparison.every(
      (item) => !Object.hasOwn(item.values, "domainPopulation"),
    ),
  ).toBe(true);
});
