import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("configures reform rules, previews the result on mobile and publishes an effect", async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    !process.env.LOCAL_E2E || !process.env.E2E_ORDINARY,
    "Requires an isolated reform fixture",
  );
  test.setTimeout(90000);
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
  const tag = randomUUID().slice(0, 6);
  await page.goto("/manage/reforms");
  await page.getByRole("button", { name: "Добавить показатель" }).click();
  await page
    .getByRole("textbox", { name: "Название", exact: true })
    .fill("Тестовый показатель " + tag);
  await page
    .getByRole("textbox", { name: "Группа", exact: true })
    .fill("Локальная проверка");
  await page.getByLabel("Единица эффекта").selectOption("PERCENT");
  const small = page.getByRole("group", { name: "Малая реформа", exact: true });
  await small.getByLabel("Минимум").fill("1");
  await small.getByLabel("Максимум").fill("5");
  await page.getByRole("button", { name: "Сохранить показатель" }).click();
  await expect(
    page.getByText("Показатель и диапазоны сохранены."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Критерии оценки реформ" }).click();
  await page.getByRole("button", { name: "Добавить критерий" }).click();
  const criterion = page.getByRole("group", { name: /^Критерий \d+$/ }).last();
  await criterion
    .getByRole("textbox", { name: "Название", exact: true })
    .fill("Тестовый критерий " + tag);
  await criterion.getByLabel("Максимум баллов").fill("100");
  const previous = page.getByRole("group", { name: /^Критерий \d+$/ });
  for (let index = 0; index < (await previous.count()) - 1; index++)
    await previous.nth(index).getByLabel("Активен", { exact: true }).uncheck();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Опубликовать критерии" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Опубликована версия" }),
  ).toBeVisible();

  const stateResponse = await page.request.post("/api/states", {
    headers: { origin },
    data: {
      name: "Земля реформ " + tag,
      shortName: "Реформа " + tag,
      government: "Княжество",
      ruler: "Ада",
      capital: "Марк",
      description: "",
    },
  });
  expect(stateResponse.status()).toBe(201);
  const { id: state } = await stateResponse.json();
  await page.goto(`/states/${state}/orders/new`);
  await page
    .getByRole("textbox", { name: "Заголовок", exact: true })
    .fill("Испытательная реформа " + tag);
  await page
    .getByLabel("Текст приказа", { exact: true })
    .fill("Реформа в изолированной базе.");
  await page
    .getByRole("button", { name: "Подать приказ", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Испытательная реформа " + tag }),
  ).toBeVisible();
  const order = page.url().split("/").at(-1);
  await page.goto(`/manage/orders/${order}`);
  await page.getByRole("button", { name: "Взять на рассмотрение" }).click();
  await page.getByLabel("Решение по реформе").selectOption("approve");
  await page
    .getByRole("combobox", { name: "Игровой показатель", exact: true })
    .selectOption({ label: "Тестовый показатель " + tag });
  await page.getByLabel("Общая оценка").fill("90");
  await expect(page.getByRole("slider")).toHaveValue("90");
  await expect(page.locator(".reform-evaluation .reform-score")).toHaveText(
    "+4,5%",
  );
  if (info.project.name === "chromium") {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
    await page.screenshot({
      path: info.outputPath("reforms-verder-390.png"),
      fullPage: true,
    });
  }
  await page
    .getByLabel("Текст вердикта", { exact: true })
    .fill("Реформа одобрена.");
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Опубликовать вердикт", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Вердикт администрации", exact: true }),
  ).toBeVisible();
  await page.goto(`/states/${state}/effects`);
  await expect(
    page.locator(".effect-value").filter({ hasText: "+4,5%" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Вердикт", exact: true }).click();
  await expect(page.locator(".reform-result")).toContainText("+4,5%");
  await page.goto("/manage/effects");
  await page
    .locator("summary:visible")
    .getByText("Назначить эффект", { exact: true })
    .click();
  const assignment = page
    .locator("details.effect-action:visible")
    .filter({ has: page.getByText("Назначить эффект", { exact: true }) });
  await assignment
    .getByRole("combobox", { name: "Государство", exact: true })
    .selectOption({ label: "Земля реформ " + tag });
  await assignment
    .getByLabel("Название модификатора")
    .fill("Назначенный эффект " + tag);
  await assignment
    .getByRole("combobox", { name: "Игровой показатель", exact: true })
    .selectOption({ label: "Тестовый показатель " + tag });
  await assignment.locator('input[name="magnitude"]').fill("3");
  await assignment
    .getByRole("combobox", { name: "Продолжительность", exact: true })
    .selectOption("permanent");
  await assignment
    .getByLabel("Основание")
    .fill("Основание изолированного теста.");
  await assignment
    .getByRole("button", { name: "Подтвердить назначение", exact: true })
    .click();
  await expect(
    page.getByText("Модификатор назначен.", { exact: true }),
  ).toBeVisible();
  await page.goto(`/states/${state}/effects?status=ACTIVE`);
  await expect(
    page.getByRole("heading", {
      name: "Назначенный эффект " + tag,
      exact: true,
    }),
  ).toBeVisible();
  if (info.project.name === "chromium") {
    await page.screenshot({
      path: info.outputPath("effects-state-390.png"),
      fullPage: true,
    });
  }
  await page.getByRole("link", { name: "История изменений" }).click();
  await expect(
    page.getByText("Основание · Основание изолированного теста."),
  ).toBeVisible();
});
