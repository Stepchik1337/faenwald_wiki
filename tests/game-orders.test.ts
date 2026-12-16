import { inbox } from "@/server/notifications";
import { randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";

process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("@/server/db");
const { changeOrder, readOrder, listOrders } =
  await import("@/server/game-orders");
const { loadAccount } = await import("@/server/accounts");
const { recentAudit } = await import("@/server/game-admin");
const { createState, setStateStatus } = await import("@/server/game-states");
const { manageTurns, advanceDueTurns } = await import("@/server/game-turns");
const [admin, owner, outsider, judge] = Array.from({ length: 4 }, randomUUID);
const start = Date.parse("2035-01-01T00:00:00Z");
let state: string;
let turn: string;
beforeAll(async () => {
  await migrateTurso();
  for (const [id, role, login] of [
    [admin, "SUPERADMIN", "ordinary"],
    [owner, "PLAYER", "player"],
    [outsider, "PLAYER", "stranger"],
    [judge, "JUDGE", "judge"],
  ]) {
    await db.execute(
      sql`INSERT INTO users(id,name,login,password_hash) VALUES(${id},${login},${login},'fixture')`,
    );
    await db.execute(sql`INSERT INTO game_user_roles VALUES(${id},${role})`);
  }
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
  await setStateStatus(admin, state, "ACTIVE");
});

it("preserves order and verdict revisions, rights, audit, economy and history across turns", async () => {
  const id = randomUUID();
  const submit = {
    action: "submit",
    turn,
    title: "Северный приказ",
    body: "Первый текст",
  };
  const economy = await rows(
    db,
    sql`SELECT * FROM game_state_economies WHERE state_id=${state}`,
  );
  await expect(changeOrder(outsider, state, id, submit)).rejects.toMatchObject({
    status: 403,
  });
  expect(await changeOrder(owner, state, id, submit)).toEqual({
    id,
    version: 1,
  });
  expect(await changeOrder(owner, state, id, submit)).toEqual({
    id,
    version: 1,
  });
  await expect(
    changeOrder(owner, state, id, { ...submit, body: "Подмена" }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    changeOrder(owner, state, id, {
      action: "revise",
      version: 1,
      title: "Скрытая правка",
      body: "Нельзя",
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    changeOrder(owner, state, id, { action: "review", version: 1 }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    changeOrder(judge, state, id, { action: "review", version: 1 }),
  ).rejects.toMatchObject({ status: 403 });
  expect(await readOrder(outsider, id, state)).toBeNull();
  expect(await readOrder(null, id, state)).toBeNull();
  expect((await listOrders(outsider, state, {}))?.counts).toEqual([]);
  expect(
    (await listOrders(owner, state, { q: "сЕвЕрНЫй" }))?.items,
  ).toHaveLength(1);
  expect(
    await rows(
      db,
      sql`SELECT * FROM game_state_economies WHERE state_id=${state}`,
    ),
  ).toEqual(economy);
  await db.execute(sql`INSERT INTO game_user_permissions(user_id,permission_id) VALUES
    (${judge},'orders.read.all'),(${judge},'orders.review'),(${outsider},'audit.read')`);
  expect(
    (
      await changeOrder(admin, state, id, {
        action: "assign",
        version: 1,
        assignee: judge,
      })
    ).version,
  ).toBe(2);
  expect(
    (await listOrders(judge, null, { mine: "1" }))?.items.map(
      (item) => item.id,
    ),
  ).toEqual([id]);
  await changeOrder(judge, state, id, { action: "review", version: 2 });
  await expect(
    changeOrder(owner, state, id, { action: "withdraw", version: 2 }),
  ).rejects.toMatchObject({ status: 409 });
  await changeOrder(admin, state, id, {
    action: "draft",
    version: 3,
    body: "Тайный черновик",
  });
  expect((await readOrder(admin, id, undefined, true))?.draft).toBe(
    "Тайный черновик",
  );
  expect(JSON.stringify(await readOrder(owner, id, state))).not.toContain(
    "Тайный",
  );
  await changeOrder(judge, state, id, {
    action: "return",
    version: 4,
    reason: "Уточнить срок.",
  });
  expect((await readOrder(owner, id, state))?.history[0].reason).toBe(
    "Уточнить срок.",
  );
  const submissions = await Promise.allSettled(
    ["Второй текст", "Старая вкладка"].map((body) =>
      changeOrder(owner, state, id, {
        action: "revise",
        version: 5,
        title: "Уточнённый приказ",
        body,
      }),
    ),
  );
  expect(
    submissions.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  expect(
    (await readOrder(owner, id, state))?.revisions.map((r) => r.revision),
  ).toEqual([2, 1]);
  await changeOrder(judge, state, id, { action: "review", version: 6 });
  await changeOrder(admin, state, id, {
    action: "publish",
    version: 7,
    body: "Опубликованный вердикт",
    confirmed: true,
  });
  await changeOrder(admin, state, id, {
    action: "correct",
    version: 8,
    body: "Исправленный вердикт",
    confirmed: true,
  });
  expect(
    (await readOrder(owner, id, state))?.verdicts.map((v) => v.body),
  ).toEqual(["Исправленный вердикт", "Опубликованный вердикт"]);
  expect(await readOrder(outsider, id, state)).toBeNull();
  expect(
    await recentAudit((await loadAccount(outsider))!, 0, {
      action: "order.submit",
    }),
  ).toEqual([]);
  const events = await recentAudit((await loadAccount(admin))!, 0, {
    turn: 1,
    state,
  });
  expect(
    events.filter((e) => e.action.startsWith("order.")).map((e) => e.action),
  ).toEqual(
    expect.arrayContaining([
      "order.submit",
      "order.assign",
      "order.review",
      "order.return",
      "order.revise",
      "order.publish",
      "order.correct",
    ]),
  );
  expect(JSON.stringify(events)).not.toContain("Опубликованный вердикт");
  await changeOrder(admin, state, id, {
    action: "visibility",
    version: 9,
    visibility: "PUBLIC",
    confirmed: true,
  });
  const published = await readOrder(null, id, state);
  expect(published?.verdicts).toHaveLength(1);
  expect(published?.revisions).toEqual([]);
  await changeOrder(admin, state, id, {
    action: "visibility",
    version: 10,
    visibility: "PRIVATE",
    confirmed: true,
  });
  expect(await readOrder(null, id, state)).toBeNull();
  await advanceDueTurns(start + 48 * 3_600_000);
  expect((await readOrder(owner, id, state))?.order.turn_id).toBe(turn);
  const feed = await inbox(owner);
  expect(feed.items.map((i) => i.kind)).toEqual([
    "correct",
    "publish",
    "review",
    "return",
    "review",
  ]);
  expect(feed.count).toBe(5);
  expect((await inbox(judge)).items.map((i) => i.kind)).toEqual([
    "revise",
    "assign",
  ]);
  expect((await inbox(outsider, {}, "all")).count).toBe(0);
  expect((await inbox(owner, {}, feed.items[0].id)).count).toBe(4);
  expect((await inbox(owner, {}, "all")).count).toBe(0);
  expect((await inbox(admin)).count).toBe(0);
  const withdrawn = randomUUID();
  await changeOrder(owner, state, withdrawn, submit);
  await changeOrder(owner, state, withdrawn, {
    action: "withdraw",
    version: 1,
  });
  expect((await readOrder(owner, withdrawn, state))?.order.status).toBe(
    "WITHDRAWN",
  );
  expect(
    await recentAudit((await loadAccount(admin))!, 0, {
      action: "order.withdraw",
    }),
  ).toHaveLength(1);
  expect(await rows(db, sql`PRAGMA foreign_key_check`)).toEqual([]);
});

it("round-trips extended orders, including replay, revision and surrogate boundaries", async () => {
  const id = randomUUID(),
    body = "Я".repeat(23999) + "🦅" + "ю".repeat(226001) + "\n";
  const submit = { action: "submit", title: "Указ", body, turn };
  await changeOrder(owner, state, id, submit);
  await changeOrder(owner, state, id, submit);
  await changeOrder(admin, state, id, { action: "review", version: 1 });
  await changeOrder(admin, state, id, {
    action: "return",
    version: 2,
    reason: "Уточнить",
  });
  await changeOrder(owner, state, id, {
    action: "revise",
    version: 3,
    title: "Указ",
    body: body + "Конец",
  });
  const result = await readOrder(owner, id, state);
  expect(result?.order.body).toBe(body + "Конец");
  expect(result?.revisions[1].body).toBe(body);
  expect(await readOrder(outsider, id, state)).toBeNull();
});
it("allows only one decision and preserves the private verdict when withdrawn", async () => {
  const id = randomUUID();
  await changeOrder(owner, state, id, {
    action: "submit",
    title: "Запрос",
    body: "Текст",
    turn,
  });
  await changeOrder(admin, state, id, { action: "review", version: 1 });
  await changeOrder(admin, state, id, {
    action: "draft",
    version: 2,
    body: "Секрет",
  });
  await expect(
    changeOrder(outsider, state, id, { action: "withdraw", version: 3 }),
  ).rejects.toMatchObject({ status: 403 });
  const publish = {
    action: "publish",
    body: "Итог",
    confirmed: true,
    version: 3,
  };
  const results = await Promise.allSettled([
    changeOrder(owner, state, id, { action: "withdraw", version: 3 }),
    changeOrder(admin, state, id, publish),
    changeOrder(admin, state, id, {
      action: "return",
      reason: "Уточнить",
      version: 3,
    }),
  ]);
  expect(results.map((x) => x.status)).toEqual([
    "fulfilled",
    "rejected",
    "rejected",
  ]);
  for (const r of results.slice(1))
    expect(r).toMatchObject({ reason: { status: 409 } });
  await expect(
    changeOrder(admin, state, id, { ...publish, version: 4 }),
  ).rejects.toMatchObject({ status: 409 });
  const doc = await readOrder(owner, id, state);
  expect(doc?.order.status).toBe("WITHDRAWN");
  expect(doc?.draft).toBe("");
  expect(doc?.verdicts).toEqual([]);
  expect((await readOrder(admin, id, undefined, true))?.draft).toBe("Секрет");
});

it("bundles the same additive migration for the Worker and local installs", async () => {
  const { readFile } = await import("node:fs/promises");
  const { createClient } = await import("@libsql/client");
  const { ensureOrderSchema, orderTable, orderSchemaVersion } =
    await import("@/server/migrations/orders");
  expect(
    (await readFile("migrations/" + orderSchemaVersion, "utf8")).trim(),
  ).toBe(orderTable);
  const client = createClient({ url: "file::memory:" });
  try {
    await client.executeMultiple(
      "CREATE TABLE migrations(name TEXT PRIMARY KEY); CREATE TABLE game_order_revisions(order_id TEXT,revision INTEGER,PRIMARY KEY(order_id,revision)); INSERT INTO game_order_revisions VALUES('old',1);",
    );
    await ensureOrderSchema(client);
    await ensureOrderSchema(client);
    await client.execute(
      "INSERT INTO game_order_continuations VALUES ('old',1,'текст')",
    );
    expect(
      (await client.execute("SELECT * FROM migrations")).rows,
    ).toHaveLength(1);
    expect((await client.execute("pragma foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("limits withdrawal to the assigned reviewer and rechecks access", async () => {
  const id = randomUUID();
  await changeOrder(owner, state, id, {
    action: "submit",
    turn,
    title: "Стража",
    body: "Текст",
  });
  await changeOrder(admin, state, id, {
    action: "assign",
    assignee: judge,
    version: 1,
  });
  await changeOrder(owner, state, id, { action: "withdraw", version: 2 });
  expect((await inbox(judge, { kind: "withdraw", state })).items[0].href).toBe(
    "/manage/orders/" + id,
  );
  await db.execute(
    sql`DELETE FROM game_user_permissions WHERE user_id=${judge} AND permission_id='orders.review'`,
  );
  expect((await inbox(judge)).count).toBe(0);
  await db.execute(sql`UPDATE users SET suspended=1 WHERE id=${judge}`);
  await expect(inbox(judge)).rejects.toMatchObject({ status: 403 });
});
