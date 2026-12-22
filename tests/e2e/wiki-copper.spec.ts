import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("catalog views keep the search and only expose readable articles", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Найти статью", { exact: true }).fill("Баронство");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await page.getByRole("link", { name: "Карточки", exact: true }).click();
  await expect(page.locator(".wiki-cards")).toContainText("Баронство");
  await page.getByRole("link", { name: "Таблица", exact: true }).click();
  await expect(page.locator(".wiki-table")).toContainText("Баронство");
  await page.locator(".wiki-table a").first().click();
  await page.getByRole("link", { name: "Карта связей →" }).click();
  await expect(page.locator(".wiki-network")).toContainText("Баронство");
  await page.getByRole("link", { name: "Родство и династии" }).click();
  await expect(page).toHaveURL(/family=1/);
  await page.goto("/random");
  await expect(page).toHaveURL(/\/a\/FW-/);
});
test("visual grid in new article edits without publishing", async ({
  page,
}) => {
  test.skip(!process.env.LOCAL_E2E, "Requires local administrator");
  const local = await readFile(".local-credentials.txt", "utf8");
  await page.goto("/login");
  await page
    .getByLabel("Логин или email", { exact: true })
    .fill(local.match(/Email: (.+)/)![1]);
  await page
    .getByLabel("Пароль", { exact: true })
    .fill(local.match(/Password: (.+)/)![1]);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL("/profile");
  await page.goto("/admin/new");
  await page.getByRole("button", { name: "Таблица", exact: true }).click();
  for (let i = 1; i <= 3; i++)
    await page.getByLabel("Строка 1, столбец " + i).fill("Поле " + i);
  await page.getByLabel("Строка 2, столбец 1").fill("Тест");
  await page.getByRole("button", { name: "Применить таблицу" }).click();
  await page.locator(".visual-page td").first().click();
  await expect(page.getByLabel("Строка 2, столбец 1")).toHaveValue("Тест");
  await page.getByLabel("Строка 2, столбец 1").fill("Тест 2");
  await page.getByRole("button", { name: "Применить таблицу" }).click();
  await expect(page.locator(".visual-page td").first()).toHaveText("Тест 2");
  await page.getByText(/^Карточка и связи ·/).click();
  await page.getByRole("button", { name: "＋ Добавить связь" }).click();
  await expect(page.locator(".relation-edit select").first()).toHaveValue(
    "related_to",
  );
});
