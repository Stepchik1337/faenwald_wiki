import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("the office links the registry, historical turn and private review", async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    !process.env.LOCAL_E2E || !process.env.E2E_ORDINARY,
    "Requires an ordinary on an isolated database",
  );
  const origin = new URL(baseURL!).origin;
  const credentials = readFileSync(".local-credentials.txt", "utf8");
  await page.goto("/login");
  await page
    .getByLabel("Логин или email", { exact: true })
    .fill(credentials.match(/Email: (.+)/)![1]);
  await page
    .getByLabel("Пароль", { exact: true })
    .fill(credentials.match(/Password: (.+)/)![1]);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL("/profile");
  await page.goto("/manage/turns");
  const start = page.getByRole("button", {
    name: "Создать календарь и начать первый ход",
  });
  if (await start.isVisible()) {
    await page.getByLabel("Начальный игровой год").fill("1220");
    await page.getByLabel("Реальных часов между сменами").fill("48");
    await page
      .getByLabel("Окончание первого хода (UTC)")
      .fill(new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 16));
    await start.click();
    await expect(
      page.getByRole("complementary", { name: "Игровое время" }),
    ).toContainText("ХОД 1");
  }
  const name = "Княжество Северных Марок " + randomUUID().slice(0, 8);
  const created = await page.request.post("/api/states", {
    headers: { origin },
    data: {
      name,
      shortName: "Марки",
      government: "Княжество",
      ruler: "Ада",
      capital: "Марки",
      description: "",
    },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  expect(
    (
      await page.request.patch(`/api/states/${id}`, {
        headers: { origin },
        data: { action: "status", status: "ACTIVE" },
      })
    ).ok(),
  ).toBe(true);
  await page.goto(`/states/${id}`);
  const reportPath = await page
    .getByRole("link", { name: "Открыть отчёт текущего хода" })
    .getAttribute("href");
  const turnId = reportPath!.split("/").at(-1);
  const draft = await page.request.post(`/api/states/${id}/reports`, {
    headers: { origin },
    data: { action: "create", turnId },
  });
  expect(draft.ok()).toBe(true);
  const { version, report_input: input } = await draft.json();
  expect(
    (
      await page.request.post(`/api/states/${id}/reports`, {
        headers: { origin },
        data: { action: "submit", turnId, version, input, confirmed: true },
      })
    ).ok(),
  ).toBe(true);

  async function layouts(tag: string) {
    if (info.project.name !== "chromium") return;
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1280, 720],
      [768, 1024],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath(`office-${tag}-${width}x${height}.png`),
        animations: "disabled",
        fullPage: false,
      });
    }
  }

  await page.goto("/manage");
  await expect(
    page.getByRole("heading", { name: "Административный центр" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Ожидают активации", exact: true }),
  ).toBeVisible();
  await layouts("overview");
  await page
    .getByRole("navigation", { name: "Инструменты управления" })
    .getByRole("link", { name: "Государства", exact: true })
    .click();
  await page.getByLabel("Государство", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Применить фильтры" }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await layouts("registry");
  await row.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Административная карточка" })
    .getByRole("link", { name: "Отчётность" })
    .click();
  await page.getByRole("link", { name: "Ход 1 · Сдан" }).click();
  await expect(
    page.getByRole("heading", { name: "Отчёт за ход 1" }),
  ).toBeVisible();
  await layouts("review");
  await page.getByLabel("Внутренний комментарий").fill("Показатели сверены.");
  await page.getByRole("button", { name: "Отметить ознакомление" }).click();
  await expect(page.getByText("Отметка сохранена.")).toBeVisible();
  await expect(
    page.getByText("Просмотрен", { exact: true }).first(),
  ).toBeVisible();
  await page.goto("/manage/reports?status=complete");
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText(
    "Просмотрен",
  );
});
