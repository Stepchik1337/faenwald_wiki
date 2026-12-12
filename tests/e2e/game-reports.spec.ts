import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("the state office restores a draft, lays out the ledger and submits one historical report", async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    !process.env.LOCAL_E2E || !process.env.E2E_ORDINARY,
    "Requires an ordinary on an isolated database",
  );
  const credentials = readFileSync(".local-credentials.txt", "utf8");
  const origin = new URL(baseURL!).origin;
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
    await page
      .getByRole("spinbutton", { name: "Начальный игровой год" })
      .fill("1230");
    await page.getByLabel("Реальных часов между сменами").fill("72");
    await page
      .getByLabel("Окончание первого хода (UTC)")
      .fill(new Date(Date.now() + 72 * 3_600_000).toISOString().slice(0, 16));
    await start.click();
    await expect(
      page.getByRole("complementary", { name: "Игровое время" }),
    ).toContainText("ХОД 1");
  }
  const created = await page.request.post("/api/states", {
    headers: { origin },
    data: {
      name: "Сарнское княжество",
      shortName: "Сарна",
      government: "Княжество",
      ruler: "Алев",
      capital: "Арден",
      description: "",
    },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const saved = await page.request.get(`/api/states/${id}/economy`);
  const { input, version } = await saved.json();
  input.domain.population = 10000;
  input.domain.growth = 0.03;
  input.domain.productivityLimit = 0.7;
  input.domain.exploitationLimit = 0.7;
  input.treasury.opening = 10000;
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
  const metricId = randomUUID();
  const suffix = metricId.slice(0, 6);
  const title = "Прирост " + suffix;
  const createMetric = await page.request.post("/api/manage/reforms", {
    headers: { origin },
    data: {
      action: "metric",
      id: metricId,
      version: 0,
      name: title,
      group: "Демография",
      units: "POINTS",
      direction: "INCREASE",
      position: 0,
      description: "",
      dimension: "",
      binding: null,
      active: true,
      ranges: { small: null, medium: null, large: null },
    },
  });
  expect(createMetric.ok()).toBe(true);
  await page.goto("/manage/effects");
  await page
    .locator("summary:visible")
    .getByText("Применение в экономике и симулятор", { exact: true })
    .click();
  await page
    .locator(".game-economy-rules")
    .getByRole("combobox", { name: "Игровой показатель" })
    .selectOption(metricId);
  await page.getByText("Симулятор без записи", { exact: true }).click();
  await expect(
    page.getByText("В допустимых пределах выбранного поля.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: /Применять автоматически/ }).check();
  await page.getByRole("button", { name: "Сохранить привязку" }).click();
  await expect(
    page.getByText("Редакция 1 · с хода", { exact: false }),
  ).toBeVisible();
  const turnText = await page
    .locator(".effect-workspace > p")
    .first()
    .innerText();
  const currentTurn = Number(/Текущий ход · (\d+)/.exec(turnText)?.[1]);
  const effect = await page.request.post("/api/manage/effects", {
    headers: { origin },
    data: {
      action: "grant",
      id: randomUUID(),
      stateId: id,
      metricId,
      name: "Плодородие " + suffix,
      description: "",
      magnitude: 0.5,
      direction: "INCREASE",
      reason: "Браузерная проверка",
      timing: { kind: "temporary", start: currentTurn, duration: 1 },
    },
  });
  expect(effect.ok()).toBe(true);
  await page.goto(`/states/${id}`);
  await page.getByRole("link", { name: "Открыть отчёт текущего хода" }).click();
  await page.getByRole("button", { name: "Начать отчёт" }).click();
  const navigation = page.getByRole("navigation", { name: "Разделы отчёта" });
  await navigation.getByRole("button", { name: "Домен", exact: true }).click();
  await page.getByRole("button", { name: "Установить P = E = 2/3" }).click();
  await page.getByLabel("Прирост населения").fill("4");
  await expect(page.getByText("Черновик на этом устройстве")).toBeVisible();
  await page
    .getByRole("navigation", { name: "Разделы государства" })
    .getByRole("link", { name: "Отчётность" })
    .click();
  await page
    .getByRole("link", { name: "Продолжить отчёт", exact: true })
    .click();
  await navigation.getByRole("button", { name: "Домен", exact: true }).click();
  await page.reload();
  await expect(page.getByLabel("Прирост населения")).toHaveValue("4");
  if (info.project.name === "chromium") {
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [360, 800],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath(`reports-${width}x${height}.png`),
        animations: "disabled",
        fullPage: true,
      });
    }
  }
  const save = page.getByRole("button", { name: "Сохранить черновик" });
  const reportRoute = `**/api/states/${id}/reports`;
  await page.route(reportRoute, (route) => route.abort("internetdisconnected"));
  await save.click();
  await expect(page.locator(".report-error")).toContainText(
    "Связь с сервером прервалась",
  );
  await expect(page.getByLabel("Прирост населения")).toHaveValue("4");
  await page.unroute(reportRoute);
  await page.getByRole("button", { name: "Сохранить черновик" }).click();
  await expect(page.getByText("Черновик сохранён на сервере.")).toBeVisible();
  await navigation
    .getByRole("button", { name: "Итоговая проверка", exact: true })
    .click();
  await page
    .getByText("Влияние игровых модификаторов", { exact: false })
    .click();
  await expect(
    page.getByText("Плодородие " + suffix, { exact: false }),
  ).toBeVisible();
  await expect(page.getByText(/4\s*% → 4,5\s*%/)).toBeVisible();
  await page.getByRole("button", { name: "Проверить и сдать" }).click();
  await page.getByRole("button", { name: "Подтвердить сдачу" }).click();
  await expect(
    page.getByRole("heading", { name: "Итоговая ведомость" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "История отчётности" }).first().click();
  await expect(
    page.getByRole("heading", { name: "Динамика развития" }),
  ).toBeVisible();
  await expect(page.locator(".report-timeline li")).toHaveCount(1);
  await page.goto("/states/" + id);
  await expect(page.getByText(/Завершён отчёт за ход/)).toBeVisible();
  if (info.project.name === "chromium")
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: info.outputPath("ux04-campaign-" + width + ".png"),
        fullPage: true,
      });
    }
  const guest = await page.context().browser()!.newContext({ baseURL });
  try {
    const publicPage = await guest.newPage();
    await publicPage.goto("/states/" + id);
    await expect(
      publicPage.getByRole("heading", { name: "Сарнское княжество" }),
    ).toBeVisible();
    await expect(publicPage.locator(".player-space")).toHaveCount(0);
    await expect(
      publicPage.getByRole("region", { name: "Экономические показатели" }),
    ).toHaveCount(0);
    await expect(publicPage.getByText(/Завершён отчёт за ход/)).toHaveCount(0);
  } finally {
    await guest.close();
  }
});
