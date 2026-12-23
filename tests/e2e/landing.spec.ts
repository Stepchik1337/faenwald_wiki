import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
test("Juice landing connects to real wiki routes without language or footer placeholders", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".landing-page")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "FAENWALD WPG", exact: true }),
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
const platformSections = [
  {
    title: "Мир Фенвальда",
    description: "Интерактивная карта государств, фенвальдское полотно войны",
    action: "Исследовать",
    href: "/map",
    heading: "Мир Фенвальда",
  },
  {
    title: "Игровой справочник",
    description:
      "Богатая история нашего великого государства и варварских окрестностей",
    action: "Открыть",
    href: "/catalog",
    heading: "Статьи энциклопедии",
  },
  {
    title: "Данные о государстве",
    description: "Сводки, отчеты. Рай всякого крючкотворца",
    action: "Просмотреть",
    href: "/states",
    heading: "Данные о государстве",
  },
] as const;

test("platform cards, direct routes and shared navigation", async ({
  page,
}) => {
  for (const [index, section] of platformSections.entries()) {
    await page.goto("/");
    const cards = page.getByRole("region", { name: "Разделы платформы" });
    await expect(cards.getByRole("link")).toHaveCount(3);
    const card = cards.getByRole("link").filter({ hasText: section.title });
    await expect(card).toHaveAttribute("href", section.href);
    await expect(
      card.getByRole("heading", { name: section.title }),
    ).toBeVisible();
    await expect(
      card.getByText(section.description, { exact: true }),
    ).toBeVisible();
    await expect(
      card.getByText(section.action, { exact: false }),
    ).toBeVisible();
    await expect(
      card.getByText(`0${index + 1}`, { exact: true }),
    ).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(section.href);
    await expect(
      page.getByRole("heading", { name: section.heading, level: 1 }),
    ).toBeVisible();

    if (section.href === "/catalog") {
      const space = page.getByRole("combobox", { name: /^Пространство/ });
      await expect(space).toHaveValue("");
      for (const value of ["Lore", "Rules", "Archive"]) {
        await expect(space.locator(`option[value="${value}"]`)).toHaveCount(1);
      }
    } else {
      await page.goto(section.href);
      await page.reload();
      await expect(
        page.getByRole("heading", { name: section.heading, level: 1 }),
      ).toBeVisible();
      await expect(
        section.href === "/map"
          ? page.getByRole("region", { name: "Карта Фенвальда" })
          : page.getByRole("navigation", {
              name: "Каталог государств",
            }),
      ).toBeVisible();
    }

    const toggle = page.locator(".platform-toggle");
    if (await toggle.isVisible()) await toggle.click();
    const nav = page.getByRole("navigation", { name: "Основные разделы" });
    await expect(nav.getByRole("link")).toHaveCount(4);
    await expect(
      nav.getByRole("link", { name: "Тактические сражения", exact: true }),
    ).toHaveAttribute("href", "/battle");
    for (const destination of platformSections) {
      const link = nav.getByRole("link", {
        name: destination.title,
        exact: true,
      });
      await expect(link).toHaveAttribute("href", destination.href);
      if (destination.href === section.href) {
        await expect(link).toHaveAttribute("aria-current", "page");
      } else {
        await expect(link).not.toHaveAttribute("aria-current", "page");
      }
    }
    const first = nav.getByRole("link").first();
    await first.focus();
    await page.keyboard.press("Tab");
    await expect(nav.getByRole("link").nth(1)).toBeFocused();
    const next = index === 1 ? platformSections[2] : platformSections[1];
    if (index === 1) await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(next.href);
    await page.getByRole("link", { name: "FAENWALD WPG", exact: true }).click();
    await expect(page).toHaveURL("/");
  }
});

test("platform navigation and cards fit a tablet viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  for (const route of ["/", "/map", "/catalog", "/states"]) {
    await page.goto(route);
    await expect(page.getByRole("main")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(820);
  }
  await page.goto("/a/FW-ART-000002/barony");
  await expect(
    page.getByRole("navigation", { name: "Основные разделы" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "К обзору" }).click();
  const toggle = page.locator(".platform-toggle");
  if (await toggle.isVisible()) await toggle.click();
  await expect(
    page.getByRole("navigation", { name: "Основные разделы" }),
  ).toBeVisible();
});

test("downloaded design entry opens the functional wiki", async ({ page }) => {
  await page.goto(
    pathToFileURL(resolve("design/juice-qQPPBLFb3hrKnRl/design.html")).href,
  );
  await expect(page).toHaveURL("http://localhost:3000/");
  await expect(page.locator(".landing-page")).toBeVisible();
});

test("shared header, guest guides and keyboard search", async ({
  page,
}, info) => {
  await page.goto("/catalog");
  await expect(page.locator(".global-bar")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("catalog.png") });
  await page.getByRole("button", { name: "Поиск по платформе" }).click();
  const input = page.locator("#global-search");
  await input.fill("экономка");
  await expect(page.locator("#command-0")).toHaveAttribute(
    "href",
    "/help#economy",
  );
  await input.fill("как создать государство");
  await expect(page.locator("#command-0")).toHaveAttribute(
    "href",
    "/help#state",
  );
  await expect(page.locator('#commands a[href="/states/new"]')).toHaveCount(0);
  await input.press("ArrowDown");
  await input.press("ArrowUp");
  await input.press("Enter");
  await expect(page).toHaveURL("/help#state");
  await page.keyboard.press("Control+k");
  await input.fill("экономика");
  await expect(page.locator("#command-0")).toBeVisible();
  await page.screenshot({ path: info.outputPath("search.png") });
  await input.press("Escape");
  await expect(input).toHaveCount(0);
});
