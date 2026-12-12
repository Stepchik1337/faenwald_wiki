import { randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";

process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, rows, sql } = await import("@/server/db");
const { loadAccount } = await import("@/server/accounts");
const { createState, saveEconomy, setStateStatus } =
  await import("@/server/game-states");
const { newStateEconomy } = await import("@/domain/game-states");
const { manageTurns, advanceDueTurns, readTurnOffice } =
  await import("@/server/game-turns");
const { changeReport, readReport } = await import("@/server/game-reports");
const { recentAudit } = await import("@/server/game-admin");
const {
  readOfficeOverview,
  readOfficeRegistry,
  readStateOffice,
  readAdjudication,
  recordReportReview,
} = await import("@/server/administration");

const ordinary = randomUUID(),
  judge = randomUUID(),
  player = randomUUID(),
  clerk = randomUUID();
const start = Date.parse("2035-01-01T00:00:00Z");
let first: string,
  current: string,
  submitted: string,
  waiting: string,
  delayed: string,
  pending: string,
  later: string;
beforeAll(async () => {
  await migrateTurso();
  for (const [id, login, role] of [
    [ordinary, "ordinary", "SUPERADMIN"],
    [judge, "judge", "JUDGE"],
    [player, "alder", "PLAYER"],
    [clerk, "clerk", "PLAYER"],
  ]) {
    await db.execute(
      sql`INSERT INTO users(id,login,name,password_hash) VALUES(${id},${login},${login},'fixture')`,
    );
    await db.execute(
      sql`INSERT INTO game_user_roles (user_id,role_id) VALUES(${id},${role})`,
    );
  }
  await db.execute(
    sql`INSERT INTO game_user_permissions(user_id,permission_id) VALUES(${clerk},'reports.read.all')`,
  );
  const state = (name: string, amount: number, active = true) =>
    (async () => {
      const id = await createState(player, {
        name,
        shortName: name,
        government: "Княжество",
        ruler: "Ада",
        capital: name,
        description: "",
      });
      const input = newStateEconomy();
      input.domain.population = amount;
      input.treasury.opening = amount;
      await saveEconomy(player, id, 1, input);
      if (active) await setStateStatus(ordinary, id, "ACTIVE");
      return id;
    })();
  waiting = await state("Верхняя Сарна", 1000);
  delayed = await state("Ольховый Берег", 2000);
  pending = await state("Лесная марка", 50, false);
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
  const draft = await changeReport(player, waiting, {
    action: "create",
    turnId: first,
  });
  if (!("id" in draft)) throw new Error();
  await changeReport(player, waiting, {
    action: "submit",
    turnId: first,
    version: draft.version,
    input: draft.report_input,
    confirmed: true,
  });
  submitted = draft.id;
  await advanceDueTurns(start + 3600000);
  current = (await readTurnOffice(ordinary, 0)).active.id;
  later = await state("Вольные земли", 500);
  await changeReport(player, waiting, { action: "create", turnId: current });
});

it("counts each active state once and hides unrelated authority", async () => {
  const overview = await readOfficeOverview(ordinary);
  expect(overview).toMatchObject({
    states: { active: 3, pending: 1 },
    playerCount: 2,
    reporting: { draft: 1, new: 1, overdue: 1, complete: 0, outside: 0 },
    unread: 1,
  });
  expect(await readOfficeOverview(judge)).toMatchObject({ playerCount: null });
  expect(await readOfficeOverview(player)).toMatchObject({
    states: null,
    playerCount: null,
    reporting: null,
    unread: null,
  });
  expect(await readOfficeRegistry(player, {}, 0)).toBeNull();
  expect(await readOfficeRegistry(clerk, {}, 0, true)).toBeNull();
});

it("filters and paginates the shared work queue after applying authorization", async () => {
  const { changeOrder, listOrders } = await import("@/server/game-orders");
  const { officeNavigation } = await import("@/domain/office-navigation");
  const { queueReturn } = await import("@/domain/office-queue");
  for (let i = 0; i < 31; i++) {
    await changeOrder(player, waiting, randomUUID(), {
      action: "submit",
      turn: current,
      title: "Приказ " + i,
      body: "Тестовая запись",
    });
  }
  const filters = {
    queueType: "order",
    queueStatus: "SUBMITTED",
    queueTurn: current,
    queueState: "ВЕРХНЯЯ",
  };
  const a = (await readOfficeOverview(ordinary, filters))!.queue!;
  const b = (await readOfficeOverview(ordinary, {
    ...filters,
    queuePage: "4",
  }))!.queue!;
  expect(a).toMatchObject({
    total: 31,
    page: 1,
    items: expect.arrayContaining([{ ...a.items[0], state_id: waiting }]),
  });
  const firstPage = await listOrders(ordinary, null, {
    state: waiting,
    turn: current,
    page: "1",
  });
  const secondPage = await listOrders(ordinary, null, {
    state: waiting,
    turn: current,
    page: "2",
  });
  expect(firstPage?.items).toHaveLength(31);
  expect(secondPage?.items).toHaveLength(1);
  expect(firstPage?.items.slice(0, 30).map(({ id }) => id)).not.toContain(
    secondPage?.items[0].id,
  );
  expect(
    await listOrders(clerk, null, { state: waiting, page: "2" }),
  ).toBeNull();
  expect(a.items).toHaveLength(10);
  expect(b.items).toHaveLength(1);
  expect(a.items.map((row) => row.item_id)).not.toContain(b.items[0].item_id);
  expect(
    (
      await readOfficeOverview(ordinary, {
        queueType: "report",
        queueStatus: "overdue",
        queueTurn: first,
      })
    )?.queue?.items,
  ).toMatchObject([{ state_id: delayed, turn: 1 }]);
  expect(
    (
      await readOfficeOverview(ordinary, {
        queueType: "report",
        queueStatus: "unreviewed",
      })
    )?.queue?.items,
  ).toMatchObject([{ item_id: submitted }]);
  expect((await readOfficeOverview(clerk, filters))?.queue).toMatchObject({
    total: 0,
    items: [],
    sections: [],
  });
  const judgeAccount = (await loadAccount(judge))!;
  const menu = officeNavigation(judgeAccount).flatMap(({ links }) =>
    links.map(({ href }) => href),
  );
  expect(menu).toContain("/manage/reports");
  expect(menu).not.toContain("/manage/roles");
  expect(queueReturn("//example.com/manage")).toBeNull();
  expect(queueReturn("/manage?queueType=order&queuePage=2&ignored=1")).toBe(
    "/manage?queueType=order&queuePage=2#queue",
  );
});

it("filters by Unicode state and owner, honors debt and sorts only authorized economy", async () => {
  expect(
    (
      await readOfficeRegistry(
        ordinary,
        { q: "ОЛЬХОВЫЙ", owner: "ALDER", debt: "yes", status: "ACTIVE" },
        0,
      )
    )?.list.map((row) => row.id),
  ).toEqual([delayed]);
  expect(
    (
      await readOfficeRegistry(
        ordinary,
        { sort: "population", dir: "desc", status: "ACTIVE" },
        0,
      )
    )?.list.map((row) => row.id),
  ).toEqual([delayed, waiting, later]);
  expect(
    (await readOfficeRegistry(ordinary, { status: "DRAFT" }, 0))?.list.map(
      (row) => row.id,
    ),
  ).toEqual([pending]);
  const privateReader = await readOfficeRegistry(
    clerk,
    { sort: "treasury" },
    0,
  );
  expect(privateReader).toBeNull();
  expect((await readStateOffice(ordinary, waiting, 0))?.members).toMatchObject([
    { handle: "alder", access: "OWNER" },
  ]);
});

it("projects historical enrollment, overdue and neighboring reports", async () => {
  const past = await readOfficeRegistry(judge, { turn: first }, 0, true);
  expect(past?.list.find((row) => row.id === later)).toMatchObject({
    report_status: "outside",
    overdue: 0,
  });
  expect(past?.list.find((row) => row.id === delayed)).toMatchObject({
    report_status: "new",
    overdue: 1,
  });
  expect(past?.list.find((row) => row.id === waiting)).toMatchObject({
    report_status: "complete",
    overdue: 0,
  });
  const data = await readAdjudication(judge, submitted);
  expect(data?.report).toMatchObject({
    number: 1,
    author: "alder",
    status: "COMPLETED",
  });
  expect(data?.report.next).not.toBeNull();
  expect(await readAdjudication(player, submitted)).toBeNull();
  expect(await readAdjudication(clerk, submitted)).toBeNull();
});

it("audits private versioned review marks without changing economics or duplicating resources", async () => {
  const before = await readReport(player, waiting, first);
  await expect(
    recordReportReview(player, submitted, {
      expected: null,
      status: "SEEN",
      comment: "Х",
    }),
  ).rejects.toThrow("Доступ");
  const mark = await recordReportReview(judge, submitted, {
    expected: null,
    status: "SEEN",
    comment: "Служебное примечание",
  });
  expect(
    await recordReportReview(judge, submitted, {
      expected: null,
      status: "SEEN",
      comment: "Служебное примечание",
    }),
  ).toEqual(mark);
  await expect(
    recordReportReview(ordinary, submitted, {
      expected: null,
      status: "ATTENTION",
      comment: "Проверить",
    }),
  ).rejects.toThrow("Конфликт");
  await recordReportReview(ordinary, submitted, {
    expected: mark.id,
    status: "ATTENTION",
    comment: "Проверить",
  });
  expect(
    (await readAdjudication(judge, submitted))?.notes.map(
      (item) => item.status,
    ),
  ).toEqual(["ATTENTION", "SEEN"]);
  expect(await readReport(player, waiting, first)).toEqual(before);
  const logs = await recentAudit((await loadAccount(ordinary))!, 0, {
    state: waiting,
    turn: 1,
  });
  expect(
    logs.filter((event) => event.action.startsWith("report.review")),
  ).toHaveLength(2);
  expect(
    logs.find((event) => event.action === "report.review.update"),
  ).toMatchObject({
    report_id: submitted,
    report_turn: 1,
    state_name: "Верхняя Сарна",
  });
  await db.execute(sql`INSERT INTO game_user_permissions(user_id,permission_id)
    VALUES(${clerk},'audit.read'),(${player},'audit.read')`);
  const clerkLogs = await recentAudit((await loadAccount(clerk))!, 0);
  expect(clerkLogs.some((event) => event.action === "report.submit")).toBe(
    true,
  );
  expect(
    clerkLogs.some((event) => event.action.startsWith("report.review")),
  ).toBe(false);
  const unrelated = await createState(clerk, {
    name: "Чужая земля",
    shortName: "Земля",
    government: "Княжество",
    ruler: "Ада",
    capital: "Земля",
    description: "",
  });
  expect(unrelated).toBeTruthy();
  await db.execute(sql`DELETE FROM game_user_permissions
    WHERE user_id=${clerk} AND permission_id='reports.read.all'`);
  const restricted = await recentAudit((await loadAccount(clerk))!, 0);
  expect(JSON.stringify(restricted)).not.toContain(submitted);
  expect(restricted.some((event) => event.action.startsWith("report."))).toBe(
    false,
  );
  expect(JSON.stringify(logs)).not.toContain("Служебное примечание");
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
});

it("limits player summaries to current memberships and report access", async () => {
  const { readPlayer } = await import("@/server/player-workspace");
  expect(await readPlayer(clerk, waiting, true)).toBeNull();
  expect(
    (await readPlayer(clerk, null, true))?.choices.map((s) => s.id),
  ).not.toContain(waiting);
  const summary = await readPlayer(player, delayed, true);
  expect(summary?.cycles[0]).toMatchObject({ next_id: first, overdue: 1 });
  const own = await readPlayer(player, waiting, true);
  expect(own?.history[0]?.turn_id).toBe(first);
  expect(own?.cycles[0]?.draft_id).toBeTruthy();
  await db.execute(
    sql`INSERT INTO game_state_members VALUES(${waiting},${clerk},'MANAGER')`,
  );
  try {
    expect((await readPlayer(clerk, waiting, true))?.history).toHaveLength(1);
    await db.execute(
      sql`DELETE FROM game_user_roles WHERE user_id=${clerk} AND role_id='PLAYER'`,
    );
    expect(await readPlayer(clerk, waiting, true)).toBeNull();
  } finally {
    await db.execute(
      sql`INSERT OR IGNORE INTO game_user_roles(user_id,role_id) VALUES(${clerk},'PLAYER')`,
    );
    await db.execute(
      sql`DELETE FROM game_state_members WHERE state_id=${waiting} AND user_id=${clerk}`,
    );
  }
  expect(await readPlayer(clerk, waiting, true)).toBeNull();
});
