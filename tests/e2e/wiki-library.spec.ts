import { test, expect } from "@playwright/test";

test("wiki catalogue preserves section and presentation without replacing platform navigation", async ({
  page,
}) => {
  await page.goto("/catalog");
  const nav = page.getByRole("navigation", { name: "Энциклопедия" });
  await nav.getByText("Разделы", { exact: true }).click();
  await expect(page).toHaveURL("/catalog/sections");
  await page
    .getByRole("main")
    .getByRole("link", { name: /Игровой справочник ·/ })
    .click();
  await page.getByRole("link", { name: "Таблица", exact: true }).click();
  await expect(page).toHaveURL(/space=Rules.*view=table/);
  await expect(page.getByRole("table")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("table")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("link", { name: "Карточки", exact: true }).click();
  await expect(page.getByRole("table")).toHaveCount(0);
  await nav.getByText("Хронология").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Хронология",
  );
  await nav.getByText("Правки").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Правки");
  await page.getByRole("main").getByText("История правок →").first().click();
  await expect(page).toHaveURL(/changes\?article=FW-/);
  await page.goto("/");
  await expect(nav).toHaveCount(0);
});
