import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("public navigation, preview, export and access boundaries", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Мир, правила, история/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Поиск по платформе" }).click();
  await page.locator("#global-search").fill("Баронство");
  await expect(page.locator("#command-0")).toContainText("Баронство");
  await page.locator("#global-search").press("Enter");
  await expect(page).toHaveURL(/\/a\/FW-ART-000002\//);
  await expect(
    page.getByRole("heading", { name: "Баронство", exact: true }),
  ).toBeVisible();
  const article = page
    .locator(".prose")
    .getByRole("link", { name: "Провинция", exact: true });
  await article.focus();
  await expect(page.getByRole("tooltip")).toContainText("Провинция");
  await article.click();
  await expect(
    page.getByRole("heading", { name: "Провинция", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Обратные ссылки" }),
  ).toBeVisible();
  for (const path of [
    "/llms.txt",
    "/llms-full.txt",
    "/api/export?format=json",
    "/api/search?q=PRIVATE_SENTINEL",
    "/api/platform-search?q=PRIVATE_SENTINEL",
    "/api/platform-search?q=Секретный",
    "/api/platform-search?q=DRAFT_SENTINEL",
  ]) {
    const result = await request.get(path);
    expect(result.ok()).toBeTruthy();
    const text = await result.text();
    expect(text).not.toContain("PRIVATE_SENTINEL");
    expect(text).not.toContain("DRAFT_SENTINEL");
    expect(text).not.toContain("Секретный тестовый материал");
  }
  await page.getByRole("button", { name: "К обзору", exact: true }).click();
  await page.getByRole("button", { name: "Скачать всё" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Статей:");
  await page.getByRole("button", { name: "Закрыть ×" }).click();
  await page.goto("/admin");
  await expect(page).toHaveURL(/login/);
  const denied = await request.post("/api/admin/articles", {
    data: { action: "save" },
  });
  expect(denied.ok()).toBeFalsy();
  expect((await request.get("/api/export?scope=accessible")).ok()).toBeFalsy();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
test("editor publishes, saves isolated drafts, restores and archives", async ({
  page,
  request,
}) => {
  test.skip(
    !process.env.E2E_ADMIN_PASSWORD && !process.env.LOCAL_E2E,
    "Set E2E_ADMIN_EMAIL/PASSWORD or LOCAL_E2E=1 for the ignored local credentials",
  );
  const local = process.env.LOCAL_E2E
    ? await readFile(".local-credentials.txt", "utf8")
    : "";
  const email = process.env.E2E_ADMIN_EMAIL || local.match(/Email: (.+)/)![1];
  const password =
    process.env.E2E_ADMIN_PASSWORD || local.match(/Password: (.+)/)![1];
  await page.goto("/login");
  await page.getByLabel("Логин или email", { exact: true }).fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL("/profile");
  await page.goto("/admin");
  const drawer = page.getByRole("button", {
    name: "Открыть административную навигацию",
  });
  if (await drawer.isVisible()) await drawer.click();
  for (const name of ["Статьи", "Создать статью", "Категории и теги"])
    await expect(
      page
        .getByRole("navigation", { name: "Административная навигация" })
        .getByRole("link", { name, exact: true }),
    ).toBeVisible();
  await page
    .getByRole("link", { name: "Категории и теги", exact: true })
    .click();
  await expect(page.getByLabel("Пространство", { exact: true })).toBeVisible();
  await expect(
    page.getByLabel("Пространство", { exact: true }).locator("option"),
  ).toHaveText(["Мир Фенвальда", "Игровой справочник", "Архив"]);
  const scoped = await page.request.get("/api/export?scope=accessible");
  expect(scoped.ok()).toBeTruthy();
  expect(await scoped.text()).toContain("PRIVATE_SENTINEL_DO_NOT_EXPORT");
  expect(await (await page.request.get("/llms-full.txt")).text()).not.toContain(
    "PRIVATE_SENTINEL",
  );
  if (await drawer.isVisible()) await drawer.click();
  await page.getByRole("link", { name: "Создать статью", exact: true }).click();
  await expect(page).toHaveURL("/admin/new");
  await expect(
    page.getByRole("heading", { name: "Новая статья", exact: true }),
  ).toBeVisible();
  const title = "Тест Playwright " + Date.now();
  await page.getByLabel("Название", { exact: true }).fill(title);
  await page.getByText(/^Параметры статьи ·/).click();
  await page
    .getByLabel("Адрес страницы", { exact: true })
    .fill("playwright-" + Date.now());
  await page
    .getByLabel("Описание", { exact: true })
    .fill("Демонстрационная проверка публикации");
  await page
    .getByLabel("Текст статьи", { exact: true })
    .fill("## Проверка\n\nPUBLISHED_E2E");
  await page.getByLabel("Демонстрационный материал").check();
  await page.getByRole("button", { name: "Предпросмотр", exact: true }).click();
  await expect(page.getByLabel("Текст статьи", { exact: true })).toBeHidden();
  await expect(page.locator(".manuscript-preview")).toContainText(
    "PUBLISHED_E2E",
  );
  await page.getByRole("button", { name: "Рядом", exact: true }).click();
  await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Изменения сохранены");
  const search = await request.get(
    "/api/search?q=" + encodeURIComponent(title),
  );
  const data = await search.json();
  const id = data.articles[0].public_id;
  expect(data.articles[0].content.markdown).toContain("PUBLISHED_E2E");
  await page
    .getByLabel("Текст статьи", { exact: true })
    .fill("DRAFT_E2E_SHOULD_STAY_PRIVATE");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("status")).toContainText("Черновик сохранён");
  expect(
    await (await request.get("/api/export?article=" + id)).text(),
  ).not.toContain("DRAFT_E2E");
  await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Изменения сохранены");
  await page
    .getByRole("button", { name: "Восстановить как новую публикацию" })
    .first()
    .click();
  await expect(page.getByLabel("Текст статьи", { exact: true })).toContainText(
    /PUBLISHED_E2E/,
  );
  await page.getByRole("button", { name: "В архив", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Изменения сохранены");
  expect(
    (
      await (
        await request.get("/api/search?q=" + encodeURIComponent(title))
      ).json()
    ).articles.some((a: { public_id: string }) => a.public_id === id),
  ).toBe(false);
});

test("reading is the default, technical details stay in the working mode", async ({
  page,
}) => {
  await page.goto("/a/FW-ART-000002/barony");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "reading");
  await expect(page.locator("article>.eyebrow")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Копировать Markdown" }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Индекс для ИИ" })).toHaveCount(
    0,
  );
  await expect(page.locator(".brand")).toHaveText(/FAENWALD\s*WPG/);
  await page.getByRole("button", { name: "К обзору", exact: true }).click();
  await expect(page.locator("article>.eyebrow")).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "work");
  await page.locator(".mode-switch").click();
  await expect(page.locator("article>.eyebrow")).toBeHidden();
  await page.goto("/catalog?space=Rules");
  await expect(page.locator(".article-row small")).toHaveCount(0);
  await expect(page.getByLabel("Пространство")).toContainText(
    "Игровой справочник",
  );
});
