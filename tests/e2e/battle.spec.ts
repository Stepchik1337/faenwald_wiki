import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

test("Тренировка загружается локально и сохраняет состояние при смене режима", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.url().includes("/battle-runtime/") && response.status() >= 400)
      errors.push(response.url());
  });
  page.on("console", (msg) => {
    if (msg.type() === "error" && /hydration|react error/i.test(msg.text()))
      errors.push(msg.text());
  });
  await page.goto("/battle");
  const game = page.frameLocator('iframe[title="Тактические сражения"]');
  await expect(game.getByText("Поле", { exact: true })).toBeVisible();
  for (const filename of readdirSync("public/battle-runtime")) {
    const response = await request.get("/battle-runtime/" + filename);
    expect(response.ok()).toBe(true);
    expect(
      (await response.body()).equals(
        readFileSync("public/battle-runtime/" + filename),
      ),
    ).toBe(true);
  }
  const mobile = info.project.name === "mobile";
  await game.getByText("Расстановка", { exact: true }).click();
  await expect(game.getByText("Готов", { exact: true })).toBeVisible();
  await game.getByText("Сражение", { exact: true }).click();
  const queue = game.getByText("Текущий ход", { exact: true });
  const sizeList = mobile
    ? [
        [390, 844],
        [844, 390],
      ]
    : [
        [1366, 768],
        [1920, 1080],
        [2560, 1440],
        [1366, 768],
      ];
  for (const [width, height] of sizeList) {
    await page.setViewportSize({ width, height });
    await expect(queue).toBeInViewport();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight + 1,
        ),
      )
      .toBe(true);
    await page.screenshot({
      path: info.outputPath("battle-" + width + ".png"),
    });
  }
  await page.getByRole("button", { name: "На весь экран" }).click();
  const drawer = game.getByRole("button", { name: /^Сценарии/ });
  await expect(drawer).toContainText("Встречный бой");
  for (const name of ["Перестрелка", "Стена копий", "Сшибка"]) {
    await drawer.click();
    await game.getByRole("button", { name: new RegExp(name) }).click();
    await expect(drawer).toContainText(name);
  }
  if (!mobile) {
    const attack = game.getByRole("button", { name: "Атака", exact: true });
    await attack.click();
    const target = game.locator('polygon[data-cell-key="3,7"][transform]');
    await expect(target).toHaveCount(2);
    await target.last().click();
    await expect(game.locator("main")).toContainText("2 / 3");
    await expect(game.locator("main")).toContainText("52 ❤️");
    await expect(game.locator("main")).toContainText("61 📯");
  }
  await game.getByRole("button", { name: /Завершить ход/ }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "На весь экран" }),
  ).toBeVisible();
  await expect(drawer).toContainText("Сшибка");
  await expect(
    page.getByRole("link", { name: "FAENWALD WPG", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("Тренировка восстанавливается после перезагрузки и из JSON", async ({
  page,
}) => {
  await page.goto("/battle");
  const game = page.frameLocator('iframe[title="Тактические сражения"]');
  const click = (name: string) =>
    game.getByRole("button", { name, exact: true }).click();
  const enter = () => game.getByText("Сражение", { exact: true }).click();
  const drawer = game.getByRole("button", { name: /^Сценарии/ });
  await enter();
  await drawer.click();
  await game.getByRole("button", { name: /Сшибка/ }).click();
  await click("Сохранения");
  await click("Сохранить");
  await expect(game.getByRole("dialog", { name: "Тренировка" })).toContainText(
    "сохранена в браузере",
  );
  const download = page.waitForEvent("download");
  await click("Экспорт JSON");
  const file = await (await download).path();
  await page.reload();
  await enter();
  await expect(drawer).toContainText("Встречный бой");
  await click("Сохранения");
  await click("Загрузить");
  await click("Восстановить");
  await expect(drawer).toContainText("Сшибка");
  await game.getByRole("button", { name: /^Завершить ход/ }).click();
  await click("Сохранения");
  const input = game.locator("input[type=file]");
  await input.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(game.getByRole("dialog", { name: "Тренировка" })).toContainText(
    "Некорректное сохранение",
  );
  await input.setInputFiles(file);
  await expect(game.getByRole("dialog", { name: "Тренировка" })).toContainText(
    "команд 0",
  );
  await click("Восстановить");
  await expect(drawer).toContainText("Сшибка");
});

test("Сенсорные жесты не отдают приказов, команды переживают поворот экрана", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Сенсорный профиль Chromium");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  const button = (name: string) =>
    game.getByRole("button", { name, exact: true });
  await game.getByText("Сражение", { exact: true }).tap();
  const field = game.locator("svg:has(polygon[data-cell-key])").first();
  const transform = () =>
    field.locator(":scope > g").first().getAttribute("transform");
  await button("Идти").tap();
  const bounds = (await field.boundingBox())!;
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2;
  const session = await page.context().newCDPSession(page);
  const gesture = (
    type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
    offsets: number[],
  ) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: offsets.map((offset, id) => ({ x: x + offset, y, id })),
    });
  const initial = await transform();
  await gesture("touchStart", [-35, 35]);
  await gesture("touchMove", [-75, 75]);
  await gesture("touchEnd", []);
  await expect.poll(transform).not.toBe(initial);
  const enlarged = await transform();
  await gesture("touchStart", [0]);
  await gesture("touchMove", [65]);
  await gesture("touchEnd", []);
  await expect.poll(transform).not.toBe(enlarged);
  await gesture("touchStart", [0]);
  await gesture("touchCancel", []);
  await button("Центр поля").tap();
  await button("Движение · Отмена").tap();
  await button("Поворот").tap();
  await button("60°").tap();
  await page.setViewportSize({ width: 844, height: 390 });
  await button("Сохранения").tap();
  await button("Сохранить").tap();
  const commands = await page.evaluate(
    () => JSON.parse(localStorage.getItem("faenwald.training.v1")!).commands,
  );
  expect(
    commands.map((c: { action: { type: string } }) => c.action.type),
  ).toEqual(["rotate"]);
  await button("Закрыть").tap();
  await button("Ускорить").tap();
  await button("Ускорить отряд").tap();
  await page.setViewportSize({ width: 360, height: 800 });
  await button("Центр поля").tap();
  await button("Идти").tap();
  const moves = game.locator(
    "g:has(> g[transform^=rotate]) > polygon[data-cell-key]:not([transform])",
  );
  await moves.first().tap();
  await button("Сохранения").tap();
  await button("Сохранить").tap();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("faenwald.training.v1")!).state
            .revision,
      ),
    )
    .toBe(3);
});

test("Старое сохранение BTL-02, удар и ответы на оппортун", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Сенсорный профиль Chromium");
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  const tap = (name: string) =>
    game.getByRole("button", { name, exact: true }).tap();
  await game.getByText("Сражение", { exact: true }).tap();
  async function restore() {
    await tap("Сохранения");
    await game
      .locator("input[type=file]")
      .setInputFiles("tests/e2e/fixtures/btl02.json");
    await tap("Восстановить");
  }
  async function actions() {
    await tap("Сохранения");
    await tap("Сохранить");
    const result = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("faenwald.training.v1")!).commands.map(
        (c: { action: { type: string } }) => c.action.type,
      ),
    );
    await tap("Закрыть");
    return result;
  }
  await restore();
  await tap("Атака");
  await game.locator('polygon[data-cell-key="3,7"][transform]').last().tap();
  expect(await actions()).toEqual(["attack"]);
  for (const [choice, command] of [
    ["Пропустить", "pass"],
    ["Оппортун", "opportunity"],
  ]) {
    await restore();
    await tap("Идти");
    await game
      .locator(
        "g:has(> g[transform^=rotate]) > polygon[data-cell-key]:not([transform])",
      )
      .first()
      .tap();
    await tap(choice);
    expect(await actions()).toEqual(["move", command]);
  }
});

test("Урок и собственное поле тренировки", async ({ page }, info) => {
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  const click = (name: string) =>
    game.getByRole("button", { name, exact: true }).click();
  await expect(game.getByText("Первый бой", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("guide.png") });
  for (const step of ["Синий копейщик", "Соседний гекс", "Красный противник"])
    await click(step);
  await expect(game.getByText("Первый приказ освоен")).toBeVisible();
  await game.getByText("Создать поле", { exact: true }).click();
  await click("Новое");
  await click("Поселение");
  const cell = game.locator('polygon[data-cell-key="6,7"]').first();
  const terrain = () => cell.getAttribute("data-terrain");
  await expect.poll(terrain).toBe("plain");
  await cell.click();
  await expect.poll(terrain).toBe("arcane");
  await click("Отменить");
  await expect.poll(terrain).toBe("plain");
  await click("Повторить");
  await click("Сохранить");
  await page.screenshot({ path: info.outputPath("field.png") });
  await page.reload();
  await game.getByText("Поле", { exact: true }).click();
  await game.getByLabel("Мои поля").selectOption("0");
  await expect.poll(terrain).toBe("arcane");
  await game.getByText("К бою →").click();
  await expect(game.getByText("Текущий ход")).toBeVisible();
  await expect.poll(terrain).toBe("arcane");
});

test("Расширение поля, отмена и повторная загрузка", async ({ page }, info) => {
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  const button = (name: string) =>
    game.getByRole("button", { name, exact: true });
  await game.getByText("Поле", { exact: true }).click();
  await button("Новое").click();
  await button("Дорога").click();
  await button("＋ Гексы").click();
  const add = (key: string) => game.locator('[data-add="' + key + '"]');
  const tile = (key: string) =>
    game.locator('polygon[data-cell-key="' + key + '"][data-terrain]');
  await expect(add("0,-1")).toBeInViewport();
  await add("0,-1").click();
  await expect(tile("0,-1")).toHaveAttribute("data-terrain", "path");
  await add("1,-2").click();
  await expect(tile("1,-2")).toHaveCount(1);
  await button("Отменить").click();
  await expect(tile("1,-2")).toHaveCount(0);
  await button("Повторить").click();
  await expect(tile("1,-2")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("battle-extended.png") });
  await button("Сохранить").click();
  const dl = page.waitForEvent("download");
  await button("Скачать").click();
  const file = await (await dl).path();
  await page.reload();
  await game.getByText("Поле", { exact: true }).click();
  await game.getByLabel("Мои поля").selectOption("0");
  await expect(tile("1,-2")).toHaveCount(1);
  await button("Исходное").click();
  await expect(tile("1,-2")).toHaveCount(0);
  await game.locator("input[type=file]").setInputFiles(file);
  await expect(tile("1,-2")).toHaveCount(1);
  await game.getByText("К бою →").click();
  await expect(tile("0,-1")).toHaveAttribute("data-terrain", "path");
});

for (const turns of [0, 1])
  test("Быстрый ход · поворотов " + turns, async ({ page }, info) => {
    const mobile = info.project.name === "mobile";
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1600, height: 1000 },
    );
    await page.goto("/battle");
    const game = page.frameLocator("iframe");
    await game.getByText("Сражение", { exact: true }).click();
    if (mobile)
      await game.getByRole("button", { name: "Идти", exact: true }).tap();
    else {
      await game.getByRole("button", { name: "Движение", exact: true }).click();
    }
    const route = game
      .locator(`[data-reachable][data-cost="2"][data-turns="${turns}"]`)
      .first();
    await expect(route).toBeVisible();
    const key = await route.getAttribute("data-reachable");
    const cell = game.locator(
      'polygon[data-cell-key="' + key + '"][data-terrain]',
    );
    if (!mobile) {
      await cell.hover();
      await expect(game.getByText(/Путь 2 ОД · останется 1/)).toBeVisible();
    }
    await page.screenshot({
      path: info.outputPath("battle-horizon.png"),
      scale: "css",
    });
    if (mobile) await cell.tap();
    else await cell.click();
    await expect(route).toHaveCount(0);
    await expect(game.getByRole("button", { name: /Стоп ·/ })).toHaveCount(0);
    await game.getByRole("button", { name: "Сохранения", exact: true }).click();
    await game.getByRole("button", { name: "Сохранить", exact: true }).click();
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("faenwald.training.v1")!),
    );
    expect(
      saved.commands.map((c: { action: { type: string } }) => c.action.type),
    ).toEqual([turns ? "rotate" : "move", "move"]);
    expect(
      saved.state.units.find(
        (u: { id: string }) => u.id === saved.commands[0].actorId,
      ),
    ).toMatchObject({ cell: key, left: 1 });
  });

test("Сбор войска · выбор бюджета и поля без создания комнаты", async ({
  page,
}, info) => {
  await page.goto("/battle?room=new&mode=muster");
  const lobby = page.frameLocator("iframe");
  const budget = lobby.getByLabel("Бюджет на игрока");
  await expect(budget).toHaveValue("300000");
  await budget.selectOption("600000");
  await expect(budget).toHaveValue("600000");
  await expect(lobby.getByText(/Свободных мест/)).toBeVisible();
  await budget.selectOption("150000");
  await lobby.getByLabel("Поле сражения").selectOption("1");
  await expect(budget).toHaveValue("150000");
  await expect(lobby.getByLabel("Поле сражения")).toHaveValue("1");
  await page.screenshot({ path: info.outputPath("battle-muster-lobby.png") });
  await lobby.getByLabel("Режим", { exact: true }).selectOption("classic");
  await expect(lobby.getByLabel("Сценарий")).toBeVisible();
});
