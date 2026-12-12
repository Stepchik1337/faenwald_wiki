import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("the atlas compares completed states, charts ranks and keeps private fields out of public responses", async ({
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
  async function complete(name: string, population: number) {
    const created = await page.request.post("/api/states", {
      headers: { origin },
      data: {
        name,
        shortName: "Атлас",
        government: "Княжество",
        ruler: "Ада",
        capital: "Марки",
        description: "",
      },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    const response = await page.request.get(`/api/states/${id}/economy`);
    const { input, version } = await response.json();
    input.domain.population = population;
    input.treasury.opening = 200;
    expect(
      (
        await page.request.put(`/api/states/${id}/economy`, {
          headers: { origin },
          data: { input, version },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await page.request.patch(`/api/states/${id}`, {
          headers: { origin },
          data: { action: "status", status: "ACTIVE" },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/states/${id}`);
    const path = await page
      .getByRole("link", { name: "Открыть отчёт текущего хода" })
      .getAttribute("href");
    const turnId = path!.split("/").at(-1);
    const draft = await page.request.post(`/api/states/${id}/reports`, {
      headers: { origin },
      data: { action: "create", turnId },
    });
    expect(draft.ok()).toBe(true);
    const report = await draft.json();
    expect(
      (
        await page.request.post(`/api/states/${id}/reports`, {
          headers: { origin },
          data: {
            action: "submit",
            turnId,
            version: report.version,
            input: report.report_input,
            confirmed: true,
          },
        })
      ).ok(),
    ).toBe(true);
    return { id, turnId, name };
  }
  const suffix = randomUUID().slice(0, 6);
  const a = await complete("Верхняя Сарна " + suffix, 1000);
  const b = await complete("Нижняя Сарна " + suffix, 700);
  await page.goto(
    `/states/analytics?turn=${a.turnId}&metric=population&compare=${a.id}&compare=${b.id}&history=${a.id}&focus=${a.id}`,
  );
  await expect(
    page.getByRole("heading", { name: "Мировая статистика", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".atlas-focus")).toContainText(a.name);
  await expect(page.locator(".atlas-compare")).toContainText(b.name);
  await expect(
    page.getByRole("group", { name: "История позиции" }),
  ).toBeVisible();
  await page
    .locator("#compare")
    .getByRole("button", { name: b.name, exact: true })
    .click();
  await expect(
    page.locator("#compare").getByRole("button", { name: b.name, exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  if (info.project.name === "chromium")
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1280, 720],
      [768, 1024],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath(`atlas-${width}x${height}.png`),
        animations: "disabled",
        fullPage: true,
      });
    }
  await page.goto("/manage/analytics");
  await expect(
    page.getByRole("heading", { name: "Доступность рейтингов" }),
  ).toBeVisible();
  const control = page
    .getByLabel("Публичность: Совокупное население", {
      exact: true,
    })
    .filter({ visible: true });
  await control.selectOption("PUBLIC");
  page.once("dialog", (dialog) => dialog.accept());
  await control
    .locator("..")
    .getByRole("button", { name: "Сохранить" })
    .click();
  await expect(page.getByText("Сохранено.", { exact: true })).toBeVisible();
  await expect(
    control.locator("..").getByRole("button", { name: "Сохранить" }),
  ).toBeDisabled();
  const publicContext = await page.context().browser()!.newContext({ baseURL });
  try {
    const response = await publicContext.request.get(
      `/api/analytics?turn=${a.turnId}&metric=treasury&compare=${a.id}&compare=${b.id}&history=${a.id}`,
    );
    expect(response.ok()).toBe(true);
    const data = await response.json();
    expect(data).toMatchObject({
      visible: ["population"],
      metric: null,
      list: [],
      history: [],
    });
    expect(data.totals).not.toHaveProperty("treasury");
  } finally {
    await publicContext.close();
  }
  await control.selectOption("ADMIN");
  await control
    .locator("..")
    .getByRole("button", { name: "Сохранить" })
    .click();
  await expect(
    control.locator("..").getByRole("button", { name: "Сохранить" }),
  ).toBeDisabled();
});
