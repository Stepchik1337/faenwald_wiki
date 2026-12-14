import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("Каталог · зоны, версия, расстановка, архив", async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    process.env.CATALOG_LOCAL !== "1" ||
      !baseURL?.startsWith("http://127.0.0.1:"),
  );
  const login = "map_" + randomUUID().slice(0, 8),
    password = "field-" + randomUUID();
  const req = page.request;
  const res = await req.post("/api/register", {
    headers: { origin: baseURL! },
    data: { login, password, confirmation: password },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const { csrfToken } = await (await req.get("/api/auth/csrf")).json();
  await req.post("/api/auth/callback/credentials", {
    form: { csrfToken, login, password, json: "true" },
  });
  await page.goto("/battle");
  const g = page.frameLocator("iframe");
  await g.getByText("Поле", { exact: true }).click();
  const click = async (name: string) =>
    g.getByRole("button", { name, exact: true }).click();
  const mode = g.getByLabel("Слой редактора");
  await mode.selectOption("blue");
  await g.locator('polygon[data-cell-key="6,7"][data-terrain]').click();
  await expect(g.locator('[data-mark="blue"]')).toHaveCount(1);
  await click("Отменить");
  await expect(g.locator('[data-mark="blue"]')).toHaveCount(0);
  await click("Повторить");
  await g.getByLabel("Название поля").fill("Лесной берег");
  await click("Каталог");
  await click("Сохранить как личное");
  const card = g.getByRole("button", { name: /Лесной берег/ });
  await card.first().click();
  await g.getByLabel("Новое название").fill("Лесной берег II");
  await click("Переименовать");
  await g.getByRole("button", { name: /Лесной берег II/ }).click();
  await click("История");
  await expect(card).toHaveCount(2);
  await click("← Из истории");
  await card.first().click();
  await page.screenshot({ path: info.outputPath("catalog.png") });
  await click("Создать сценарий");
  await g.locator('[data-preview="6,7"]').click();
  await g.getByLabel("Сторона", { exact: true }).selectOption("red");
  await g.locator('[data-preview="6,5"]').click();
  await page.screenshot({ path: info.outputPath("scenario.png") });
  await click("Сохранить личную копию");
  await g.getByRole("button", { name: /Новый сценарий/ }).click();
  page.once("dialog", (d) => d.accept());
  await click("В архив");
  await expect(
    g.getByText("Сохранена версия 2", { exact: true }),
  ).toBeVisible();
  await g.getByLabel("Доступ", { exact: true }).selectOption("archive");
  await g.getByRole("button", { name: /Новый сценарий/ }).click();
  await click("Восстановить");
  await expect(
    g.getByText("Сохранена версия 3", { exact: true }),
  ).toBeVisible();
  await g.getByRole("button", { name: /Новый сценарий/ }).click();
  page.once("dialog", (d) => d.accept());
  await click("Запустить сохранённый бой");
  await expect(g.getByText("Текущий ход", { exact: true })).toBeVisible();
  await expect(g.getByRole("button", { name: /^Сценарии/ })).toContainText(
    "Новый сценарий",
  );
  await click("Сохранения");
  await click("Сохранить");
  await expect(g.getByRole("dialog", { name: "Тренировка" })).toContainText(
    "сохранена в браузере",
  );
  await click("Хроника и отчёт");
  await expect(g.getByRole("dialog", { name: "Хроника" })).toContainText(
    "Начальная позиция",
  );
  await page.screenshot({ path: info.outputPath("chronicle.png") });
  const download = page.waitForEvent("download");
  await click("Скачать отчёт JSON");
  expect((await download).suggestedFilename()).toBe("battle-report.json");
  await click("К тренировке");
  await page.reload();
  await g.getByText("Сражение", { exact: true }).click();
  await click("Сохранения");
  await click("Загрузить");
  await click("Восстановить");
  await expect(g.getByRole("button", { name: /^Сценарии/ })).toContainText(
    "Новый сценарий",
  );
  await expect(g.getByText("Текущий ход", { exact: true })).toBeVisible();
  await g.getByText("Поле", { exact: true }).click();
  await expect(g.locator('[data-mark="blue"]')).toHaveCount(1);
});
test("Редактор · слои, групповая зона и просмотр", async ({ page }) => {
  await page.goto("/battle?mode=field");
  const g = page.frameLocator("iframe");
  await g.getByLabel("Слой редактора").selectOption("select");
  await g.getByText("Группа · 7 гексов", { exact: true }).click();
  await g.locator('polygon[data-cell-key="6,7"][data-terrain]').click();
  await g.getByRole("button", { name: "Красные", exact: true }).click();
  const red = g.locator('[data-mark="red"]');
  await expect(red).toHaveCount(7);
  const layers = g.getByLabel("Видимость слоёв");
  await layers.selectOption("red");
  await expect(red).toHaveCount(0);
  await layers.selectOption("red");
  await expect(red).toHaveCount(7);
  await g.getByText("Вид без сетки", { exact: true }).click();
  await expect(g.locator("[data-grid-lines]")).toHaveCount(0);
  await g.getByText("Вернуться в редактор", { exact: true }).click();
  await expect(red).toHaveCount(7);
  await g.getByText("Отменить", { exact: true }).click();
  await expect(red).toHaveCount(0);
});
