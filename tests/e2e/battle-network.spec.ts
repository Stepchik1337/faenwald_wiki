import { test, expect, type Page } from "@playwright/test";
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
  await expect(gb.getByText(/ОД 2\/3/)).toBeVisible();
  await b.context().setOffline(true);
  await api(a, "command", packet({ type: "rotate", facing: 60 }, current));
  await b.context().setOffline(false);
  await expect(gb.getByText(/ОД 1\/3/)).toBeVisible();
  await b.reload();
  await expect(gb.getByText(/ОД 1\/3/)).toBeVisible();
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
  const outsider = await c.request.post(origin + "/api/battle-room", {
    headers: { origin },
    data: { v: 1, type: "lobby" },
  });
  expect((await outsider.json()).rooms).toEqual([]);
  for (const p of [a, b, c]) await p.close();
});
