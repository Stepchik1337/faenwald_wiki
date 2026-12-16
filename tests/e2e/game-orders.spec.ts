import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("restores a local order, submits it, reviews it and publishes a verdict", async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    !process.env.LOCAL_E2E || !process.env.E2E_ORDINARY,
    "Requires an isolated order fixture",
  );
  const credentials = process.env.E2E_ORDER_ENV
    ? ""
    : readFileSync(".local-credentials.txt", "utf8");
  const origin = new URL(baseURL!).origin;
  await page.goto("/login");
  await page
    .getByLabel("Логин или email", { exact: true })
    .fill(
      process.env.E2E_ORDER_ENV
        ? process.env.ADMIN_EMAIL!
        : credentials.match(/Email: (.+)/)![1],
    );
  await page
    .getByLabel("Пароль", { exact: true })
    .fill(
      process.env.E2E_ORDER_ENV
        ? process.env.ADMIN_PASSWORD!
        : credentials.match(/Password: (.+)/)![1],
    );
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL("/profile");
  await page.goto("/manage/turns");
  const createCalendar = page.getByRole("button", {
    name: "Создать календарь и начать первый ход",
  });
  if (await createCalendar.isVisible()) {
    await page
      .getByRole("spinbutton", { name: "Начальный игровой год" })
      .fill("1230");
    await page.getByLabel("Реальных часов между сменами").fill("72");
    await page
      .getByLabel("Окончание первого хода (UTC)")
      .fill(new Date(Date.now() + 72 * 3_600_000).toISOString().slice(0, 16));
    await createCalendar.click();
    await expect(
      page.getByRole("complementary", { name: "Игровое время" }),
    ).toContainText("ХОД 1");
  }
  const short = randomUUID().slice(0, 6);
  const created = await page.request.post("/api/states", {
    headers: { origin },
    data: {
      name: "Палата Сарны " + short,
      shortName: "Сарна " + short,
      government: "Княжество",
      ruler: "Ада",
      capital: "Марк",
      description: "",
    },
  });
  expect(created.status()).toBe(201);
  const { id: state } = await created.json();
  await page.goto(`/states/${state}/orders`);
  await page.getByRole("link", { name: "Составить приказ" }).click();
  await page
    .getByRole("textbox", { name: "Заголовок", exact: true })
    .fill("Приказ " + short);
  const area = page.getByLabel("Текст приказа", { exact: true });
  await area.fill("Распоряжение");
  await page
    .getByRole("button", { name: "Форматирование", exact: true })
    .click();
  await page.getByLabel("Стиль абзаца").selectOption("2");
  await area.press("End");
  await area.press("Enter");
  await area.press("ControlOrMeta+b");
  await page.keyboard.insertText("распоряжения");
  await expect(area.locator("strong")).toHaveText("распоряжения");
  await expect(
    page.getByRole("status").filter({ hasText: "Черновик на устройстве" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Канцелярия" }).click();

  await page.getByRole("link", { name: new RegExp("Приказ " + short) }).click();
  await expect(
    page.getByRole("textbox", { name: "Текст приказа", exact: true }),
  ).toContainText("распоряжения");
  await page.reload();
  await expect(page.getByLabel("Текст приказа", { exact: true })).toContainText(
    "распоряжения",
  );
  await page.getByRole("button", { name: "Предпросмотр", exact: true }).click();
  await expect(page.locator(".order-editor-preview strong")).toHaveText(
    "распоряжения",
  );
  if (info.project.name === "chromium") {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
    await page.screenshot({
      path: info.outputPath("orders-player-390.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 940 });
  }
  await page
    .getByRole("button", { name: "Подать приказ", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Приказ " + short, exact: true }),
  ).toBeVisible();
  const toc = page
    .getByRole("navigation", { name: "Оглавление документа" })
    .getByRole("link", { name: "Распоряжение" });
  await toc.click();
  await expect(page.locator(".prose h2:target")).toContainText("Распоряжение");
  await page.evaluate(() => history.replaceState(null, "", location.pathname));
  const id = page.url().split("/").at(-1)!;
  await page.goto("/manage/orders");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
  await page
    .getByRole("link", { name: "Приказ " + short, exact: true })
    .click();
  await page.getByRole("button", { name: "Взять на рассмотрение" }).click();
  await page
    .getByLabel("Текст вердикта", { exact: true })
    .fill("Одобрено канцелярией.");
  if (info.project.name === "chromium") {
    await page.screenshot({
      path: info.outputPath("orders-review-1440.png"),
      fullPage: true,
    });
  }
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Опубликовать вердикт", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Вердикт администрации", exact: true }),
  ).toBeVisible();
  const bell = page.getByRole("button", { name: /^Уведомления/ });
  await bell.click();
  const panel = page.locator("#inbox");
  await expect(
    panel.getByText("Вердикт опубликован", { exact: false }).first(),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("bell.png") });
  await page.keyboard.press("Escape");
  await expect(panel).not.toBeVisible();
  await bell.click();
  await panel.getByText("Все уведомления").click();
  await page.getByLabel("Тип уведомления").selectOption("publish");
  await page.getByLabel("Государство", { exact: true }).selectOption(state);
  await expect(page.locator("main article a").first()).toHaveAttribute(
    "href",
    "/states/" + state + "/orders/" + id,
  );
  await page
    .locator("main")
    .getByText("Отметить прочитанным", { exact: true })
    .first()
    .click();
  await page
    .locator("main")
    .getByText("Отметить все прочитанными")
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Уведомления · 0" }),
  ).toBeVisible();
  await page.goto("/profile");
  await page
    .getByRole("link", {
      name: new RegExp("Вердикт опубликован · Приказ " + short),
    })
    .click();
  await expect(page).toHaveURL(
    "/states/" + state + "/orders/" + id + "#verdict",
  );
  await expect(
    page.getByText("Одобрено канцелярией.", { exact: true }),
  ).toBeVisible();
  const anonymous = await page.context().browser()!.newContext();
  try {
    expect(
      (
        await anonymous.request.get(origin + `/states/${state}/orders/${id}`)
      ).status(),
    ).toBe(404);
  } finally {
    await anonymous.close();
  }
  await page.goto(`/states/${state}/orders?sort=oldest&page=1`);
  await page.screenshot({ path: info.outputPath("registry.png") });
  await page.locator(".chancery-row").first().click();
  await expect(page.locator(".order-chip")).toHaveText("Отсужен");
  await page.screenshot({ path: info.outputPath("reading.png") });
  await page.getByRole("link", { name: "← Канцелярия" }).click();
  await expect(page).toHaveURL(/sort=oldest&page=1/);
  await page.getByRole("link", { name: "Составить приказ" }).click();
  await page
    .getByRole("textbox", { name: "Заголовок", exact: true })
    .fill("О проведении переписи");
  await page.getByRole("button", { name: "Добавить блок" }).click();
  await expect(
    page.getByRole("button", { name: "Таблица", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Добавить блок" }).click();
  await area.fill("Поручить канцелярии составить опись земель.");
  await area.press("ControlOrMeta+a");
  const tools = page.getByRole("group", { name: "Контекстные инструменты" });
  await tools.getByRole("button", { name: "Жирный" }).click();
  await expect(area.locator("strong")).toContainText("опись земель");
  await page.screenshot({ path: info.outputPath("writing.png") });
  await area.press("ControlOrMeta+k");
  await expect(page.getByLabel("Адрес ссылки")).toBeVisible();
  await page.getByLabel("Адрес ссылки").press("Escape");
  if (info.project.name !== "chromium") return;
  await page.getByRole("button", { name: /Исходный текст/ }).click();
  const body = "Земля ".repeat(41666) + "Итог";
  await area.fill(body);
  await area.press("ControlOrMeta+s");
  await expect(page.locator(".order-toolbar")).toContainText(
    "Черновик на устройстве",
  );
  const key = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith("faenwald:orders:"),
    )!;
    localStorage.setItem(
      key.replace(/orders:[^:]+:/, "orders:foreign:"),
      JSON.stringify({
        ...JSON.parse(localStorage[key]),
        title: "Чужой черновик",
      }),
    );
    return key;
  });
  await page.reload();
  await expect
    .poll(() => area.textContent().then((s) => s?.length))
    .toBe(body.length);
  const local = await page.evaluate((k) => localStorage[k], key);
  await page
    .getByRole("button", { name: "Подать приказ", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "О проведении переписи" }),
  ).toBeVisible();
  expect(
    await page.locator(".order-document .prose p").first().textContent(),
  ).toBe(body);
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, local]);
  const checked = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().includes("/orders"),
  );
  await page.getByRole("link", { name: "← Канцелярия" }).click();
  expect((await checked).ok()).toBe(true);
  await expect(page.locator(".chancery-row")).toHaveCount(2);
  await expect(page.getByText("Чужой черновик")).toHaveCount(0);
});
