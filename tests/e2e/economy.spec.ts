import { expect, test } from "@playwright/test";

test("recalculates the workbook across the four economy sections", async ({
  page,
}) => {
  await page.goto("/states/calculator");
  const nav = page.getByRole("navigation", {
    name: "Разделы государственной канцелярии",
  });
  await expect(page.getByText(/5[\s\u00a0]179,21/).first()).toBeVisible();
  await nav.getByRole("button", { name: "Экономика", exact: true }).click();
  const domain = page.getByRole("region", { name: "Домен", exact: true });
  await domain
    .getByLabel("Технологический лимит E (%)", { exact: true })
    .fill("80");
  await domain.getByRole("button", { name: "Установить P = E = 2/3" }).click();
  await expect(
    domain.getByLabel("Производительность P (%)", { exact: true }),
  ).toHaveValue("2/3");
  await nav.getByRole("button", { name: "Общественные уклады" }).click();
  const fifth = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "Эталонный феодализм" }),
  });
  await expect(fifth.getByText("◆ Домен")).toBeVisible();
  await expect(fifth.getByText(/Не утверждено/)).toBeVisible();
  await nav.getByRole("button", { name: "Экономика", exact: true }).click();
  await domain
    .getByLabel("Производительность P (%)", { exact: true })
    .fill("66,7");
  await domain.getByLabel("Эксплуатация E (%)", { exact: true }).fill("66,7");
  await expect(domain.getByText("× Недопустимо")).toBeVisible();
  await nav.getByRole("button", { name: "Сводка государства" }).click();
  await expect(page.getByText("× Расчёт заблокирован")).toBeVisible();
  await page.getByRole("button", { name: "Сбросить параметры" }).click();
  await nav.getByRole("button", { name: "Приказы и казна" }).click();
  await page
    .getByRole("button", { name: "Увеличить количество · Агентура" })
    .click();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: /Агентура: при ненулевом количестве/ }),
  ).toBeVisible();
  await page.getByLabel("Цена агентуры", { exact: true }).fill("120,5");
  const expenses = page.getByRole("region", { name: "Прочие расходы" });
  await expenses.getByRole("button", { name: "+ Добавить строку" }).click();
  await expenses.getByLabel("Назначение").fill("Содержание дорог");
  await expenses.getByLabel("Сумма", { exact: true }).fill("6000");
  await nav.getByRole("button", { name: "Сводка государства" }).click();
  await expect(page.getByText("✓ Расчёт готов")).toBeVisible();
  await expect(page.getByText(/-941,29/).first()).toBeVisible();
  await nav.getByRole("button", { name: "Приказы и казна" }).click();
  await expect(expenses.getByLabel("Назначение")).toHaveValue(
    "Содержание дорог",
  );
  await expenses.getByRole("button", { name: /Удалить строку/ }).click();
  await expect(expenses.getByLabel("Назначение")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});
