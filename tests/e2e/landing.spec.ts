import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
test("Juice landing connects to real wiki routes without language or footer placeholders", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".landing-page")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "FAENWALD WIKI", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Featured articles|Recently published|English|Discord|Telegram|GitHub|Политика конфиденциальности|Связаться с авторами|О проекте/,
    ),
  ).toHaveCount(0);
  const links = await page
    .locator(".landing-page a")
    .evaluateAll((elements) => elements.map((el) => el.getAttribute("href")));
  expect(links.length).toBeGreaterThan(10);
  expect(
    links.every((href) => href?.startsWith("/") && !href.startsWith("/#")),
  ).toBe(true);
  await page
    .locator(".landing-space")
    .filter({ hasText: "Игровой справочник" })
    .click();
  await expect(page).toHaveURL(/catalog\?space=Rules/);
  await expect(
    page.getByRole("heading", { name: "Статьи энциклопедии", exact: true }),
  ).toBeVisible();
  await page.goto("/");
  await page.locator(".landing-category-list a").first().click();
  await expect(page).toHaveURL(/categories\//);
  await expect(page.locator("main h1")).toBeVisible();
  await page.goto("/");
  await page.locator(".landing-featured-article").first().click();
  await expect(page).toHaveURL(/\/a\/FW-/);
  await expect(page.locator(".wiki-article h1")).toBeVisible();
  await page.goto("/");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("downloaded design entry opens the functional wiki", async ({ page }) => {
  await page.goto(
    pathToFileURL(resolve("design/juice-qQPPBLFb3hrKnRl/design.html")).href,
  );
  await expect(page).toHaveURL("http://localhost:3000/");
  await expect(page.locator(".landing-page")).toBeVisible();
});
