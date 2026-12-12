import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("the office links the registry, historical turn and private review", async ({
  page,
  baseURL,
  browser,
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
  await page.locator(".account-menu summary").click();
  await page
    .locator(".account-menu")
    .getByRole("link", { name: "Управление" })
    .click();
  await expect(page).toHaveURL("/manage");
  if (await page.locator(".platform-toggle").isVisible())
    await page.locator(".platform-toggle").click();
  await page
    .locator(".global-bar nav")
    .getByRole("link", { name: "Игровой справочник" })
    .click();
  await expect(page).toHaveURL("/catalog");
  await page.goto("/manage/turns");
  const start = page.getByRole("button", {
    name: "Создать календарь и начать первый ход",
  });
  if (await start.isVisible()) {
    await page
      .getByRole("spinbutton", { name: "Начальный игровой год" })
      .fill("1220");
    await page
      .getByLabel("Реальных часов между сменами")
      .filter({ visible: true })
      .fill("48");
    await page
      .getByLabel("Окончание первого хода (UTC)")
      .filter({ visible: true })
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

  expect(
    (
      await page.request.post("/api/states", {
        headers: { origin },
        data: {
          name: "Лесная марка " + randomUUID().slice(0, 8),
          shortName: "Марка",
          government: "Княжество",
          ruler: "Ада",
          capital: "Марк",
          description: "",
        },
      })
    ).status(),
  ).toBe(201);

  const orderId = randomUUID();
  const order = await page.request.post(`/api/states/${id}/orders/${orderId}`, {
    headers: { origin },
    data: {
      action: "submit",
      turn: turnId,
      title: "Приказ для рабочей очереди",
      body: "Тестовый приказ",
    },
  });
  expect(order.ok()).toBe(true);

  async function layouts(tag: string) {
    if (info.project.name !== "chromium") return;
    if (tag === "overview")
      await expect(
        page.getByRole("heading", { name: "Рабочая очередь" }),
      ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1024, 768],
      [768, 1024],
      [360, 800],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath(`office-${tag}-${width}x${height}.png`),
        animations: "disabled",
        fullPage: tag === "overview" && width <= 768,
      });
    }
  }

  for (const path of ["/manage", "/admin"]) {
    await page.goto(path);
    const home = page.getByRole("link", {
      name: "FAENWALD WPG",
    });
    await expect(home).toHaveText(/FAENWALD\s*WPG/);
    await home.locator("svg").click();
    await expect(page).toHaveURL("/");
  }
  await page.goto("/manage");
  await expect(
    page.getByRole("heading", { name: "Административный центр" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Ожидают активации", exact: true }),
  ).toBeVisible();
  await expect(page.locator("header.global-bar nav")).toHaveCount(1);
  await expect(page.getByRole("search")).toHaveCount(1);
  await page.keyboard.press("Control+k");
  await page.locator("#global-search").fill("редактор ролей");
  await expect(page.locator("#command-0")).toHaveAttribute(
    "href",
    "/manage/roles",
  );
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("region", { name: "Таблица рабочей очереди" }),
  ).toContainText("Приказ для рабочей очереди");
  if (info.project.name === "chromium") {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: "Свернуть меню" }).click();
    await page
      .locator(".admin-sidebar")
      .getByRole("link", { name: "Статьи", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Развернуть меню" }),
    ).toBeVisible();
    await page
      .locator(".admin-sidebar")
      .getByRole("link", { name: "Административный центр", exact: true })
      .click();
    await page.getByRole("button", { name: "Развернуть меню" }).click();
  }
  await layouts("overview");
  await page.goto(
    "/manage?queueType=order&queueStatus=SUBMITTED&queueState=" +
      encodeURIComponent(name) +
      "#queue",
  );
  const queueRow = page
    .getByRole("region", { name: "Таблица рабочей очереди" })
    .getByRole("row")
    .filter({ hasText: name });
  await expect(queueRow).toContainText("Подан");
  await queueRow
    .getByRole("link", { name: "Приказ для рабочей очереди" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Приказ для рабочей очереди" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "К рабочей очереди", exact: false })
    .click();
  await expect(page).toHaveURL(/queueType=order/);
  const drawer = page.getByRole("button", {
    name: "Открыть административную навигацию",
  });
  if (await drawer.isVisible()) {
    await drawer.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await drawer.click();
  }
  await page
    .getByRole("navigation", { name: "Административная навигация" })
    .getByRole("link", { name: "Государства", exact: true })
    .click();
  await page.getByLabel("Государство", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Применить фильтры" }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await page.getByText("Дополнительные фильтры", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Сортировка", exact: true })
    .selectOption("activity");
  await page.getByRole("button", { name: "Применить фильтры" }).click();
  await expect(page).toHaveURL(/sort=activity/);
  const compact = page.getByRole("button", { name: "Компактная таблица" });
  await compact.click();
  await page.reload();
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  await compact.click();
  await page.locator(".fw-saved summary:visible").click();
  await page
    .getByRole("textbox", { name: "Название представления" })
    .fill("Северные марки");
  await page.getByRole("button", { name: "Сохранить представление" }).click();
  await expect(
    page.getByRole("link", { name: "Северные марки", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Сбросить фильтры" }).click();
  await expect(page).toHaveURL("/manage/states");
  await page.locator(".fw-saved summary:visible").click();
  await page.getByRole("link", { name: "Северные марки", exact: true }).click();
  await expect(page).toHaveURL(/sort=activity/);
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
  await page
    .getByLabel("Внутренний комментарий")
    .filter({ visible: true })
    .fill("Показатели сверены.");
  await page.getByRole("button", { name: "Отметить ознакомление" }).click();
  await expect(page.getByText("Отметка сохранена.")).toBeVisible();
  await expect(
    page.getByText("Просмотрен", { exact: true }).first(),
  ).toBeVisible();
  await page.goto("/manage/reports?status=complete");
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText(
    "Просмотрен",
  );

  if (info.project.name === "chromium") {
    const routes = [
      ["orders", "Игровые приказы"],
      ["reports", "Государственная отчётность"],
      ["users", "Пользователи"],
      ["roles", "Роли и разрешения"],
      ["effects", "Игровые модификаторы"],
      ["audit", "Журнал действий"],
    ];
    for (const [route, heading] of routes) {
      await page.goto("/manage/" + route);
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
      for (const [width, height] of [
        [360, 800],
        [768, 1024],
        [1024, 768],
        [1440, 900],
        [1920, 1080],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width);
        if (width === 360 || width === 1440)
          await page.screenshot({
            path: info.outputPath(`ux03-${route}-${width}.png`),
            fullPage: true,
          });
      }
    }
  }

  const handle = "office_" + randomUUID().slice(0, 8);
  const password = "isolated-office-test-password";
  const limited = await browser.newContext({ baseURL });
  try {
    expect(
      (
        await limited.request.post("/api/register", {
          headers: { origin },
          data: { login: handle, password, confirmation: password },
        })
      ).status(),
    ).toBe(201);
    await page.goto("/manage/users?q=" + handle);
    const userLink = await page
      .getByRole("link", { name: handle, exact: true })
      .getAttribute("href");
    expect(userLink).toBeTruthy();
    expect(
      (
        await page.request.patch("/api/game-admin", {
          headers: { origin },
          data: {
            kind: "direct",
            userId: new URL(userLink!, origin).pathname.split("/").at(-1),
            permission: "users.read",
            grant: true,
          },
        })
      ).ok(),
    ).toBe(true);
    const observer = await limited.newPage();
    await observer.setViewportSize({ width: 1280, height: 850 });
    await observer.goto("/login");
    await observer.getByLabel("Логин или email", { exact: true }).fill(handle);
    await observer.getByLabel("Пароль", { exact: true }).fill(password);
    await observer.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(observer).toHaveURL("/profile");
    await observer.goto("/manage");
    const nav = observer.getByRole("navigation", {
      name: "Административная навигация",
    });
    await expect(nav.getByRole("link", { name: "Пользователи" })).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Игровые приказы" }),
    ).toHaveCount(0);
    await expect(
      observer.getByText("Для ваших полномочий нет реестров рабочей очереди."),
    ).toBeVisible();
    if (info.project.name === "chromium")
      await observer.screenshot({
        path: info.outputPath("office-restricted-1280x850.png"),
      });
    await observer.goto("/manage/orders");
    await expect(
      observer.getByRole("heading", { name: "Раздел недоступен" }),
    ).toBeVisible();
  } finally {
    await limited.close();
  }
});
