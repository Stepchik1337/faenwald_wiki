import { test, expect, type Page } from "@playwright/test";
import { defaults } from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
import { randomUUID } from "node:crypto";
const origin = "http://127.0.0.1:8787";
const site = "http://127.0.0.1:3177";
async function account(p: Page) {
  const login = "duel_" + randomUUID().slice(0, 8),
    password = "player-test-" + randomUUID();
  const res = await p.request.post(site + "/api/register", {
    headers: { origin: site },
    data: { login, password, confirmation: password },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  const csrf = await (await p.request.get(site + "/api/auth/csrf")).json();
  await p.request.post(site + "/api/auth/callback/credentials", {
    form: { csrfToken: csrf.csrfToken, login, password, json: "true" },
  });
  expect(
    (await p.request.get(site + "/api/battle-identity")).ok(),
  ).toBeTruthy();
}
test("BTL-03 · две стороны и атомарные приказы", async ({ browser }, info) => {
  test.skip(
    process.env.BATTLE_LOCAL !== "1" || info.project.name !== "chromium",
    "Нужны локальные Next и Wrangler",
  );
  test.setTimeout(150000);
  const a = await browser.newPage(),
    b = await browser.newPage({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    }),
    c = await browser.newPage();
  for (const p of [a, b, c]) {
    await p.routeWebSocket(/webpack-hmr/, () => {});
    await account(p);
  }
  const ga = a.frameLocator("iframe"),
    gb = b.frameLocator("iframe");
  await a.goto(origin + "/battle?room=new");
  await ga.getByLabel("Сценарий").selectOption("melee-lock");
  await ga.getByText("Создать комнату").click();
  await expect(
    ga.locator("strong").filter({ hasText: "Ожидание соперника" }),
  ).toBeVisible();
  const room = new URL(a.url()).searchParams.get("room");
  const api = async (p: Page, type: string, data: object = {}) => {
    const response = await p.request.post(origin + "/api/battle-room", {
      headers: { origin },
      data: { v: 1, type, room, ...data },
    });
    return response.json();
  };
  await b.goto(a.url());
  await gb.getByRole("button", { name: "Занять свободную сторону" }).click();
  await expect(gb.getByText("Ход противника", { exact: true })).toBeVisible();
  await expect(ga.getByText("Ваш ход", { exact: true })).toBeVisible();
  await expect(ga.getByText(/● в сети/)).toBeVisible();
  await a.screenshot({ path: info.outputPath("blue.png") });
  await b.screenshot({ path: info.outputPath("red.png") });
  expect((await api(c, "join")).code).toBe(403);
  const initial = (await api(a, "sync")).state;
  expect((await api(b, "sync")).state).toEqual(initial);
  expect((await api(c, "messages")).code).toBe(403);
  expect((await api(c, "chat", { text: "test" })).code).toBe(403);
  expect((await api(a, "chat", { text: "x".repeat(301) })).code).toBe(400);
  await gb.getByRole("button", { name: /^Чат/ }).click();
  await ga.getByRole("button", { name: /^Чат/ }).click();
  await ga
    .getByLabel("Сообщение", { exact: true })
    .fill("<b>Встреча на переправе</b>");
  await ga.getByRole("button", { name: "Отправить", exact: true }).click();
  await expect(gb.getByRole("log")).toContainText(
    "<b>Встреча на переправе</b>",
  );
  await expect(gb.getByRole("log").locator("b")).toHaveCount(0);
  await b.screenshot({ path: info.outputPath("room-chat.png") });
  await gb.getByText("Закрыть чат", { exact: true }).click();
  await ga.getByText("Закрыть чат", { exact: true }).click();
  for (let i = 0; i < 4; i++)
    expect((await api(a, "chat", { text: "тест" })).posted).toBe(true);
  expect((await api(a, "chat", { text: "предел" })).code).toBe(429);
  expect((await api(a, "sync")).state).toEqual(initial);

  expect((await api(c, "watch")).code).toBe(403);
  expect((await api(b, "visibility", { enabled: true })).code).toBe(403);
  await ga.getByRole("button", { name: /^Комната / }).click();
  a.once("dialog", (d) => d.accept());
  await ga.getByText("Разрешить наблюдение", { exact: true }).click();
  await expect(
    ga.getByText("Закрыть наблюдение", { exact: true }),
  ).toBeVisible();
  await ga.getByText("Вернуться", { exact: true }).click();
  const watch = await api(c, "watch");
  expect(watch.units.length).toBe(initial.units.length);
  expect(Object.keys(watch).sort()).toEqual([
    "active",
    "field",
    "log",
    "revision",
    "round",
    "units",
  ]);
  expect((await api(c, "messages")).code).toBe(403);
  await c.goto(a.url());
  const gc = c.frameLocator("iframe");
  await gc.getByText("Наблюдать", { exact: true }).click();
  await expect(gc.getByText(/Наблюдение · Раунд/)).toBeVisible();
  await gc.locator("pattern image").evaluateAll(async (nodes) => {
    await Promise.all(
      nodes.map((el) => {
        const img = new Image();
        img.src = el.getAttribute("href")!;
        return img.decode();
      }),
    );
  });
  await c.screenshot({ path: info.outputPath("watch.png") });
  expect(
    (await api(c, "command", { op: randomUUID(), command: {} })).code,
  ).toBe(403);
  await expect(gc.getByText(/В эфире/)).toBeVisible();
  expect((await api(c, "history", { after: 0 })).code).toBe(403);
  expect((await api(a, "history", { after: 0 })).code).toBe(403);
  await api(a, "visibility", { enabled: false });

  await expect(
    gc.getByText("Наблюдение недоступно", { exact: true }),
  ).toBeVisible();
  expect((await api(a, "sync")).state).toEqual(initial);
  const packet = (action: object, state = initial) => ({
    op: randomUUID(),
    command: {
      actorId:
        state.opportunities[0]?.attackerId ?? state.order[state.turnIndex],
      revision: state.revision,
      battleId: state.battleId,
      action,
    },
  });
  const hit = packet({ type: "attack", targetId: "red-sko" });
  expect((await api(b, "command", hit)).code).toBe(409);
  expect(
    (await api(a, "command", { ...hit, user: "fake" })).error,
  ).toBeTruthy();
  expect((await api(a, "command", packet({ type: "cheat" }))).code).toBe(409);
  const race = await Promise.all([
    api(a, "command", hit),
    api(a, "command", { ...hit, op: randomUUID() }),
  ]);
  expect(race.filter((x) => x.changed)).toHaveLength(1);
  expect((await api(a, "command", hit)).state.revision).toBe(1);
  expect((await api(a, "command", packet({ type: "endTurn" }))).code).toBe(409);
  const current = (await api(b, "sync")).state;
  expect(current).toEqual(race[0].state);
  if (initial.system) {
    expect(current.system.flags["blue-lpo"].attacks).toBe(1);
    expect(
      current.units.find((v: { id: string }) => v.id === "blue-lpo").left,
    ).toBe(3);
    const turn = await api(a, "command", packet({ type: "endTurn" }, current));
    expect(turn.changed).toBe(true);
    await b.reload();
    await expect(gb.getByText("Ваш ход", { exact: true })).toBeVisible();
    expect((await api(b, "sync")).state).toEqual(turn.state);
    await api(a, "close");
    for (const p of [a, b, c]) await p.close();
    return;
  }
  await expect(gb.getByRole("button", { name: /ОД 2\/3/ })).toBeVisible();
  await b.context().setOffline(true);
  await api(a, "command", packet({ type: "rotate", facing: 60 }, current));
  await b.context().setOffline(false);
  await expect(gb.getByRole("button", { name: /ОД 1\/3/ })).toBeVisible();
  await b.reload();
  await expect(gb.getByRole("button", { name: /ОД 1\/3/ })).toBeVisible();
  await ga.getByText("Завершить ход", { exact: true }).click();
  await expect(gb.getByText("Ваш ход", { exact: true })).toBeVisible();
  await gb.getByText("Ускорить", { exact: true }).tap();
  await gb.getByText("Ускорить отряд", { exact: true }).tap();
  await expect.poll(async () => (await api(a, "sync")).state.revision).toBe(4);
  await gb.getByText("Идти", { exact: true }).tap();
  await expect(gb.locator("[data-reachable]").first()).toBeVisible();
  await expect(ga.locator("[data-reachable]")).toHaveCount(0);
  const destination = await gb
    .locator('[data-reachable][data-turns="0"][data-steps="many"]')
    .first()
    .getAttribute("data-reachable");
  await gb
    .locator(`polygon[data-cell-key="${destination}"][data-terrain]`)
    .tap();
  await expect(ga.getByText("Ваш оппортун", { exact: true })).toBeVisible();
  await ga.getByText("Пропустить оппортун", { exact: true }).click();
  await expect.poll(async () => (await api(b, "sync")).state.revision).toBe(6);
  await expect
    .poll(async () => (await api(b, "sync")).state)
    .toEqual((await api(a, "sync")).state);
  await expect(gb.getByRole("button", { name: /Стоп ·/ })).toHaveCount(0);
  await gb.getByText("Идти", { exact: true }).tap();
  await expect(gb.locator('[data-reachable="5,10"]')).toHaveAttribute(
    "data-cost",
    "2",
  );
  await gb.locator('polygon[data-cell-key="5,10"][data-terrain]').tap();
  await expect.poll(async () => (await api(a, "sync")).state.revision).toBe(8);
  const marched = (await api(b, "sync")).state;
  expect(
    marched.units.find((u: { id: string }) => u.id === "red-sko").cell,
  ).toBe("5,10");
  expect(marched).toEqual((await api(a, "sync")).state);
  expect((await api(a, "close")).status).toBe("closed");
  await expect(gb.getByText("Комната закрыта", { exact: true })).toBeVisible();
  expect((await api(c, "sync")).code).toBe(403);
  await a.goto(origin + "/battle?room=new");
  await expect(ga.getByRole("link", { name: /Закрыта/ })).toBeVisible();
  const search = ga.getByLabel("Поиск сражений");
  await search.fill("несуществующий");
  await expect(ga.getByText(/Совпадений нет/)).toBeVisible();
  await search.fill(room!);
  await ga.getByLabel("Статус сражения").selectOption("closed");
  await a.screenshot({ path: info.outputPath("battle-lobby.png") });
  await ga.getByRole("link", { name: /Посмотреть/ }).click();
  await expect(ga.getByText("Комната закрыта", { exact: true })).toBeVisible();
  expect((await api(c, "history", { after: 0 })).code).toBe(403);
  await ga.getByRole("button", { name: /Комната / }).click();
  await ga.getByText("Хроника и итоги", { exact: true }).click();
  await expect(ga.getByText("Скачать хронику")).toBeVisible();
  const outsider = await c.request.post(origin + "/api/battle-room", {
    headers: { origin },
    data: { v: 1, type: "lobby" },
  });
  expect((await outsider.json()).rooms).toEqual([]);
  for (const p of [a, b, c]) await p.close();
});

test("Сбор войска · частные составы, возврат, переподключение и старт", async ({
  browser,
}, info) => {
  test.skip(
    process.env.BATTLE_LOCAL !== "1" || info.project.name !== "chromium",
    "Нужны локальные Next и Wrangler",
  );
  test.setTimeout(120000);
  const a = await browser.newPage({ viewport: { width: 1440, height: 940 } });
  const b = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const errors: string[] = [];
  for (const p of [a, b]) {
    p.on("pageerror", (e) => errors.push(e.message));
    await p.routeWebSocket(/webpack-hmr/, () => {});
    await account(p);
  }
  const blue = a.frameLocator("iframe"),
    red = b.frameLocator("iframe");
  await a.goto(origin + "/battle?room=new");
  await blue.getByLabel("Режим", { exact: true }).selectOption("muster");
  await blue.getByLabel("Бюджет на игрока").selectOption("150000");
  await blue.getByLabel("Поле сражения").selectOption("1");
  await blue.getByText("Создать комнату").click();
  await expect(blue.getByText("Наём войска")).toBeVisible();
  const room = new URL(a.url()).searchParams.get("room");
  const api = async (p: Page, type = "sync", extra = {}) =>
    (
      await p.request.post(origin + "/api/battle-room", {
        headers: { origin },
        data: { v: 1, type, room, ...extra },
      })
    ).json();
  await expect(
    blue.getByRole("button", { name: /Тяжёлая кавалерия/ }),
  ).toBeDisabled();
  expect((await api(a, "visibility", { enabled: true })).code).toBe(403);
  expect((await api(b, "watch")).code).toBe(403);
  await blue.getByLabel("Поиск отряда").fill("копейщик");
  await blue.getByLabel("Род войск").selectOption("spear");
  await expect(
    blue.getByRole("button", { name: /Лёгкая кавалерия/ }),
  ).toHaveCount(0);
  await blue.getByRole("button", { name: /Средний копейщик/ }).click();
  await blue.getByLabel("Поиск отряда").fill("");
  await blue.getByLabel("Род войск").selectOption("");
  await blue.getByText("Сравнение и шаблоны").click();
  await blue.getByLabel("Сравнить с").selectOption({ index: 1 });
  await expect(blue.getByRole("table")).toBeVisible();
  await blue.getByText("Сравнение и шаблоны").click();
  await a.screenshot({ path: info.outputPath("battle-muster-first.png") });
  const hex = (key: string) =>
    blue.locator(`[data-cell-key="${key}"][data-terrain]`);
  await hex("6,12").click();
  await expect(blue.locator("[data-hired]")).toHaveCount(1);
  await hex("6,12").click();
  await blue.getByRole("button", { name: /↻/ }).click();
  await expect.poll(async () => (await api(a)).draft.army[0][2]).toBe(60);
  await hex("7,12").click();
  await expect(blue.locator('[data-hired="7,12"]')).toHaveCount(1);
  await blue.getByRole("button", { name: /Вернуть/ }).click();
  await expect(blue.locator("[data-hired]")).toHaveCount(0);
  await hex("5,12").click();
  await expect(blue.locator("[data-hired]")).toHaveCount(1);
  await blue.getByRole("button", { name: /Лёгкая кавалерия/ }).click();
  await hex("6,12").click();
  await expect(blue.locator("[data-hired]")).toHaveCount(2);
  await a.reload();
  await expect(blue.locator("[data-hired]")).toHaveCount(2);
  await b.goto(a.url());
  await red.getByRole("button", { name: "Занять свободную сторону" }).click();
  await expect(red.getByText("Расстановка", { exact: true })).toBeVisible();
  const hidden = await api(b);
  expect(hidden.state.units).toEqual([]);
  expect(hidden.draft.army).toEqual([]);
  expect(hidden.draft.teams).toBeUndefined();
  expect(
    (await api(b, "draft", { army: [[0, 156, 0]], ready: true, revision: 0 }))
      .code,
  ).toBe(409);
  await red.getByRole("button", { name: "Нанять на свободный гекс" }).tap();
  await expect(red.locator("[data-hired]")).toHaveCount(1);
  await a.screenshot({ path: info.outputPath("battle-muster.png") });
  await b.screenshot({ path: info.outputPath("battle-muster-mobile.png") });
  await blue.getByText("Готов к бою").click();
  await expect(red.getByText("Соперник готов")).toBeVisible();
  await blue.getByText("Снять готовность").click();
  await expect(red.getByText("Расстановка", { exact: true })).toBeVisible();
  await red.getByText("Готов к бою").tap();
  await expect(blue.getByText("Соперник готов")).toBeVisible();
  await blue.getByText("Готов к бою").click();
  await expect(blue.getByText("Ваш ход")).toBeVisible();
  await expect(red.getByText("Ход противника")).toBeVisible();
  const active = await api(a);
  expect(active.state.units).toHaveLength(3);
  expect(active.state.order[0]).toBe("blue-162");
  await blue.getByText("Завершить ход", { exact: true }).click();
  await expect.poll(async () => (await api(b)).state.revision).toBe(1);
  await b.reload();
  await expect(red.getByText("Текущий ход", { exact: true })).toBeVisible();
  expect((await api(b)).state).toEqual((await api(a)).state);
  await api(a, "close");
  expect(errors).toEqual([]);
  await a.close();
  await b.close();
});

test("Публикация → скрытый сбор → наблюдение → хроника", async ({
  browser,
}, info) => {
  test.skip(
    process.env.BATTLE_LOCAL !== "1" ||
      !process.env.BATTLE_RULES_FIXTURE ||
      info.project.name !== "chromium",
  );
  test.setTimeout(120000);
  const admin = await browser.newPage(),
    a = await browser.newPage(),
    b = await browser.newPage(),
    c = await browser.newPage();
  const auth = admin.request;
  const { csrfToken } = await (await auth.get(site + "/api/auth/csrf")).json();
  await auth.post(site + "/api/auth/callback/credentials", {
    form: {
      csrfToken,
      login: "rules@faenwald.local",
      password: process.env.BATTLE_RULES_FIXTURE!,
      json: "true",
    },
  });
  async function publish(kind: string, payload: object) {
    const res = await auth.post(site + "/api/battle-catalog", {
      headers: { origin: site },
      data: { kind, payload, action: "publish", official: true, revision: 0 },
    });
    expect(res.ok(), await res.text()).toBe(true);
    return (await res.json()).id;
  }
  const fieldId = await publish("field", {
    name: "Перешеек",
    cells: Array(196).fill("plain"),
    extra: ["-1,0"],
    marks: {
      "-1,0": { kind: "red", text: "" },
      "6,12": { kind: "blue", text: "" },
    },
  });
  const name = "Манёвры " + randomUUID().slice(0, 6);
  const item = await publish("scenario", {
    name,
    description: "Сбор на флангах",
    type: "muster",
    fieldId,
    fieldVersion: 1,
    units: [],
  });
  for (const p of [a, b, c]) {
    await p.routeWebSocket(/webpack-hmr/, () => {});
    await account(p);
  }
  const ga = a.frameLocator("iframe"),
    gc = c.frameLocator("iframe");
  await a.goto(origin + "/battle?room=new");
  await ga.getByLabel("Режим", { exact: true }).selectOption("catalog");
  await ga.getByLabel("Публикация").selectOption({ label: name + " · v1" });
  await a.screenshot({ path: info.outputPath("creation.png") });
  await ga.getByText("Создать комнату").click();
  await expect(ga.getByText("Наём войска")).toBeVisible();
  const room = new URL(a.url()).searchParams.get("room");
  const api = async (p: Page, type: string, body = {}) =>
    (
      await p.request.post(origin + "/api/battle-room", {
        headers: { origin },
        data: { v: 1, type, room, ...body },
      })
    ).json();
  expect((await api(a, "sync")).catalog.id).toBe(item);
  const create = (extra: object) =>
    a.request.post(origin + "/api/battle-room", {
      headers: { origin },
      data: {
        v: 1,
        type: "create",
        scenario: "catalog",
        side: "blue",
        kind: "scenario",
        item,
        version: 1,
        gold: 150000,
        ...extra,
      },
    });
  expect((await create({ version: 2 })).status()).toBe(409);
  expect((await create({ gold: 1 })).status()).toBe(400);
  expect((await create({ field: {} })).status()).toBe(400);
  expect((await create({ payload: "x".repeat(2200) })).status()).toBe(413);

  expect((await api(b, "join")).state.units).toEqual([]);
  expect(
    (await api(b, "draft", { army: [[0, 0, 180]], revision: 0, ready: true }))
      .code,
  ).toBe(409);
  expect(
    (
      await api(b, "draft", {
        army: [[0, 195, 180]],
        revision: 0,
        ready: true,
        price: 0,
      })
    ).error,
  ).toBeTruthy();
  await api(b, "draft", { army: [[0, 195, 180]], revision: 0, ready: true });
  expect((await api(a, "sync")).draft.army).toEqual([]);
  const { state } = await api(a, "draft", {
    army: [[0, 162, 0]],
    revision: 0,
    ready: true,
  });
  expect(state.units.map((u: { cell: string }) => u.cell)).toContain("-1,0");
  await a.reload();
  await api(a, "visibility", { enabled: true });
  await c.goto(a.url());
  await gc.getByText("Наблюдать", { exact: true }).click();
  await expect(gc.getByText(/В эфире/)).toBeVisible();
  await api(a, "command", {
    op: randomUUID(),
    command: {
      actorId: state.order[0],
      battleId: state.battleId,
      revision: 0,
      action: { type: "endTurn" },
    },
  });
  await expect(gc.getByText(/№ 1 · В эфире/)).toBeVisible();
  const url = process.env.TURSO_DATABASE_URL;
  if (url?.startsWith("file:/tmp/") && process.env.BATTLE_LOCAL === "1") {
    await b.goto(a.url());
    await expect(
      b.frameLocator("iframe").getByText("Ваш ход", { exact: true }),
    ).toBeVisible();
    const { id } = await (
      await b.request.get(site + "/api/battle-identity")
    ).json();
    const { createClient } = await import("@libsql/client");
    const db = createClient({ url });
    const suspend = (value: number) =>
      db.execute({
        sql: "UPDATE users SET suspended=? WHERE id=? AND login LIKE 'duel_%'",
        args: [value, id],
      });
    try {
      expect((await suspend(1)).rowsAffected).toBe(1);
      for (const type of ["sync", "command", "messages", "watch"]) {
        const res = await b.request.post(origin + "/api/battle-room", {
          headers: { origin },
          data: { v: 1, type, room },
        });
        expect(res.status()).toBe(401);
      }
    } finally {
      await suspend(0);
      db.close();
    }
  }

  await api(a, "close");
  await expect(gc.getByText("Наблюдение недоступно")).toBeVisible();
  await a.reload();
  await ga.getByRole("button", { name: /Комната / }).click();
  await ga.getByText("Хроника и итоги", { exact: true }).click();
  await ga.getByText("В начало", { exact: true }).click();
  await expect(ga.getByText(/0 \/ 1 · Начальная/)).toBeVisible();
  await ga.getByText("В конец", { exact: true }).click();
  await a.screenshot({ path: info.outputPath("replay.png") });
  for (const label of ["Скачать хронику", "Скачать отчёт JSON", "Отчёт TXT"]) {
    const download = a.waitForEvent("download");
    await ga.getByText(label, { exact: true }).click();
    expect(await (await download).failure()).toBeNull();
  }
  const fixedId = await publish("scenario", {
    name: "Дозор",
    description: "",
    type: "fixed",
    fieldId,
    fieldVersion: 1,
    units: ["blue", "red"].map((side, i) => ({
      side,
      cell: i ? "-1,0" : "6,12",
      troop: defaults.troops[0].id,
      facing: i ? 180 : 0,
    })),
  });
  expect((await create({ item: fixedId })).status()).toBe(400);
  const fixed = await (await create({ item: fixedId, gold: 0 })).json();
  expect(fixed.state.origin.id).toBe(fixedId);
  expect(fixed.state.units).toHaveLength(2);
  const archive = await auth.post(site + "/api/battle-catalog", {
    headers: { origin: site },
    data: { id: fixedId, revision: 1, kind: "scenario", action: "archive" },
  });
  expect(archive.ok()).toBe(true);
  expect((await create({ item: fixedId, gold: 0 })).status()).toBe(409);
  expect((await api(b, "join", { room: fixed.room })).state).toEqual(
    fixed.state,
  );
  expect((await api(c, "sync", { room: fixed.room })).code).toBe(403);
  await api(a, "close", { room: fixed.room });
  const map = await (await create({ kind: "field", item: fieldId })).json();
  expect(map.mode.field.extra).toEqual(["-1,0"]);
  await api(a, "close", { room: map.room });
  for (const p of [a, b, c, admin]) await p.close();
});
