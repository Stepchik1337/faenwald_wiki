import { test, expect } from "@playwright/test";
test("Компьютер · передача хода, пауза, сохранение, хроника и набор", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/battle");
  const game = page.frameLocator('iframe[title="Тактические сражения"]');
  const button = (name: string | RegExp) => game.getByRole("button", { name });
  await game.getByText("Против ИИ", { exact: true }).click();
  await expect(game.getByLabel("Сложность")).toBeVisible();
  await page.screenshot({ path: info.outputPath("setup.png") });
  await button("Начать тренировку").click();
  await game.getByLabel("Скорость ИИ").selectOption("30");
  await button("Пауза ИИ").click();
  await button(/^Завершить ход/).click();
  await expect(game.getByText(/ИИ на паузе/)).toBeVisible();
  await button("Продолжить").click();
  await expect(game.getByText(/Ваш ход ·/)).toBeVisible({ timeout: 20000 });
  await button("Подсказки").click();
  await expect(game.getByText(/Совет ·/)).toBeVisible();
  await button("Сохранения").click();
  await game.getByRole("button", { name: "Сохранить", exact: true }).click();
  await button("Закрыть").click();
  await page.reload();
  await game.getByText("Сражение", { exact: true }).click();
  await button("Сохранения").click();
  await button("Загрузить").click();
  await button("Восстановить").click();
  await button("Итоги и хроника").click();
  await expect(game.getByLabel("Шаг хроники")).toBeVisible();
  await expect(game.getByText(/Красные · Компьютер/).first()).toBeVisible();
  await page.goto("/battle-runtime/index.html#/computer");
  await page.getByLabel("Режим").selectOption("muster");
  await page.getByLabel("Карта").selectOption({ label: "Лесная переправа" });
  await page.getByRole("button", { name: "Собрать войско" }).click();
  await expect(
    page.locator('polygon[data-cell-key="3,7"][data-terrain]'),
  ).toHaveAttribute("data-terrain", "water");
  await page.getByRole("button", { name: "Нанять на свободный гекс" }).click();
  await page.screenshot({ path: info.outputPath("army.png") });
  await page.getByRole("button", { name: "Готов к бою" }).click();
  await expect(page.getByLabel("Скорость ИИ")).toBeVisible();
  await expect(page.getByRole("button", { name: "Подсказки" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

import { defaults } from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
test("Игра до результата и сравнение испытаний на изолированной редакции", async ({
  page,
}, info) => {
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  await page.route("**/api/battle-rules", (r) =>
    r.fulfill({ json: { id: 42, hash: "test", rules } }),
  );
  await page.goto("/battle-runtime/index.html#/computer");
  await page.getByLabel("Ваша сторона").selectOption("blue");
  await page.getByRole("button", { name: "Начать тренировку" }).click();
  await page.getByLabel("Скорость ИИ").selectOption("30");
  await expect(page.getByText(/Ваш ход ·/)).toBeVisible();
  await page.getByRole("button", { name: /Устав № 42/ }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Отступить" }).click();
  await expect(page.getByText("Отступление красных").first()).toBeVisible();
  await page.getByRole("button", { name: "Итоги и хроника" }).click();
  await expect(page.getByLabel("Шаг хроники")).toBeVisible();
  await page.screenshot({ path: info.outputPath("outcome.png") });
  await page.goto("/battle");
  await page.evaluate((rules) => {
    const el = document.createElement("iframe");
    el.title = "Испытание";
    el.width = "100%";
    el.height = "800";
    window.addEventListener("message", (e) => {
      if (e.source === el.contentWindow && e.data.type === "fw-ai-ready")
        el.contentWindow!.postMessage(
          { type: "fw-lab", payload: { draft: rules, current: rules } },
          location.origin,
        );
    });
    el.src = "/battle-runtime/index.html?aiLab=1";
    document.body.replaceChildren(el);
  }, rules);
  const lab = page.frameLocator('iframe[title="Испытание"]');
  await lab.getByLabel("Редакция").selectOption("Сравнить");
  await lab.getByRole("button", { name: "Запустить серию" }).click();
  await expect(lab.getByText(/Выполнено 2/).first()).toBeVisible();
  await expect(lab.locator("tbody tr")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("lab.png") });
  await lab.getByLabel("Редакция").selectOption("Черновик");
  await lab.getByLabel("Партий на редакцию").selectOption("10");
  await lab.getByLabel("Парные игры").check();
  await lab.getByLabel("Раундов", { exact: true }).fill("1");
  await lab.getByRole("button", { name: "Запустить серию" }).click();
  await expect(lab.locator("tbody tr")).toHaveCount(10);
  await expect(lab.getByText(/Завершённых пар · 0/)).toBeVisible();
  await expect(lab.locator("tbody tr").nth(1)).toContainText("за синих Б");
  await expect(lab.locator("tbody tr").nth(2)).toContainText("Черновик · 2");
  await page.screenshot({ path: info.outputPath("pairs.png") });
});
