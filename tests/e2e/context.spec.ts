import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
async function login(page: Page) {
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
}
test("create and edit directly in a category without the editorial dashboard", async ({
  page,
  request,
}) => {
  test.skip(
    !process.env.E2E_ADMIN_PASSWORD && !process.env.LOCAL_E2E,
    "Admin credentials required",
  );
  await login(page);
  const result = await (
    await page.request.get("/api/search?q=" + encodeURIComponent("Баронство"))
  ).json();
  const source = result.articles.find(
    (a: { content: { title: string } }) => a.content.title === "Баронство",
  );
  const category = source.content.categoryId;
  let recordId: string | undefined;
  try {
    await page.goto("/categories/" + category);
    await page
      .getByRole("button", { name: "Создать статью", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Титулы");
    const title = "Тест Playwright контекст " + Date.now();
    await dialog.getByLabel("Название статьи", { exact: true }).fill(title);
    await dialog
      .getByLabel("Краткое описание")
      .fill("Демонстрационная проверка контекстного редактора");
    await dialog
      .getByLabel("Текст статьи", { exact: true })
      .fill("## Учебный текст\n\nCONTEXT_PUBLISHED");
    await dialog.getByText("Тип, теги и публикация", { exact: true }).click();
    await dialog.getByLabel("Демонстрационный материал").check();
    await page.keyboard.press("ControlOrMeta+s");
    await expect(dialog.getByRole("status")).toContainText("Черновик сохранён");
    recordId = (await dialog
      .getByRole("link", { name: "Полный редактор", exact: true })
      .getAttribute("href"))!
      .split("/")
      .at(-1);
    const draft = await (
      await page.request.get("/api/admin/articles/" + recordId)
    ).json();
    expect(draft.draft.categoryId).toBe(category);
    expect(draft.draft.space).toBe("Rules");
    expect(
      (await request.get("/api/admin/articles/" + recordId)).status(),
    ).toBe(403);
    expect(
      (await request.get("/api/preview/" + draft.public_id)).status(),
    ).toBe(404);
    await dialog
      .getByRole("button", { name: "Опубликовать", exact: true })
      .click();
    await expect(dialog.getByRole("status")).toContainText(
      "Статья опубликована",
    );
    await dialog.getByRole("link", { name: "Открыть статью →" }).click();
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "reading");
    await expect(
      page.getByRole("button", { name: "Редактировать", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Редактировать", exact: true })
      .click();
    await expect(
      dialog.getByLabel("Текст статьи", { exact: true }),
    ).toContainText(/CONTEXT_PUBLISHED/);
    await dialog
      .getByLabel("Текст статьи", { exact: true })
      .fill("## Учебный текст\n\nCONTEXT_PRIVATE_DRAFT");
    await dialog
      .getByRole("button", { name: "Сохранить черновик", exact: true })
      .click();
    await expect(dialog.getByRole("status")).toContainText("Черновик сохранён");
    expect(
      await (
        await request.get("/api/export?article=" + draft.public_id)
      ).text(),
    ).not.toContain("CONTEXT_PRIVATE_DRAFT");
    await dialog
      .getByRole("button", { name: "Опубликовать", exact: true })
      .click();
    await expect(dialog.getByRole("status")).toContainText(
      "Статья опубликована",
    );
    await dialog.getByRole("button", { name: "Закрыть окно" }).click();
    await expect(page.locator(".wiki-article>.prose")).toContainText(
      "CONTEXT_PRIVATE_DRAFT",
    );
  } finally {
    if (recordId) {
      const current = await (
        await page.request.get("/api/admin/articles/" + recordId)
      ).json();
      await page.request.post("/api/admin/articles", {
        headers: {
          Origin: process.env.NEXTAUTH_URL || "http://localhost:3000",
        },
        data: { action: "Archived", id: recordId, version: current.version },
      });
    }
  }
});
test("immersive reading preferences and interactive administration guide", async ({
  page,
}) => {
  await page.goto("/a/FW-ART-000002/barony");
  await expect(page.locator("html")).toHaveAttribute("data-page", "article");
  await expect(page.locator("header")).toBeHidden();
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.getByRole("button", { name: "Настроить чтение" }).click();
  await page.getByRole("button", { name: "Крупнее", exact: true }).click();
  await page.getByRole("button", { name: "Узкая", exact: true }).click();
  await page.getByRole("button", { name: "Простой", exact: true }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveCSS("--reading-size", "24px");
  await expect(page.locator("html")).toHaveAttribute(
    "data-reading-font",
    "sans",
  );
  await page.getByRole("button", { name: "Оглавление", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Оглавление для чтения" })
    .getByRole("link", { name: "Обзор", exact: true })
    .click();
  await expect(page).toHaveURL(/#%D0%BE%D0%B1%D0%B7%D0%BE%D1%80|#обзор/);
  test.skip(
    !process.env.E2E_ADMIN_PASSWORD && !process.env.LOCAL_E2E,
    "Admin credentials required for guide",
  );
  await login(page);
  await page.goto("/admin");
  await page
    .getByRole("link", { name: "Руководство администратора", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ваша вики. Всё под рукой." }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Оформление текста/ }).click();
  const practice = page.getByLabel("Учебный текст", { exact: true });
  await practice.press("ControlOrMeta+a");
  await page.keyboard.insertText("Попробовали сами");
  await expect(page.locator(".guide-live-preview")).toContainText(
    "Попробовали сами",
  );
  await page.getByRole("button", { name: "Понятно, дальше →" }).click();
  await expect(page.locator(".guide-progress")).toContainText("Изучено 1");
  await page.reload();
  await expect(page.locator(".guide-progress")).toContainText("Изучено 1");
  await page.getByLabel("Найти в руководстве").fill("архив");
  await expect(
    page
      .locator(".guide-nav")
      .getByRole("button", { name: /История, восстановление и архив/ }),
  ).toBeVisible();
});

test("publishers curate the public homepage, reorder pins and return to automatic selection", async ({
  page,
  request,
  baseURL,
}, info) => {
  test.skip(!process.env.LOCAL_E2E, "Isolated database only");
  const endpoint = "/api/admin/featured",
    headers = { origin: new URL(baseURL!).origin };
  const trigger = page.getByRole("button", { name: "Выбрать статьи" });
  await page.goto("/");
  await expect(trigger).toHaveCount(0);
  expect(
    (
      await request.post(endpoint, { headers, data: { version: 0, ids: [] } })
    ).status(),
  ).toBe(403);
  await login(page);
  await page.goto("/#articles");
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Статьи на главной" });
  await expect(panel).not.toContainText("Секретный тестовый материал");
  await panel.getByLabel("Поиск доступных статей").fill("провинц");
  await panel.getByRole("button", { name: /^Провинция/ }).click();
  await panel.getByRole("button", { name: /^Вассалитет/ }).click();
  await panel.getByRole("button", { name: /Выше · Вассалитет/ }).click();
  await page.screenshot({ path: info.outputPath("featured.png") });
  await panel.getByRole("button", { name: "Сохранить" }).click();
  const titles = page.locator(".landing-featured-list h3");
  await expect(titles.first()).toHaveText("Вассалитет");
  await expect(titles.nth(1)).toHaveText("Провинция");
  await expect(titles).toHaveCount(3);
  expect(
    (
      await page.request.post(endpoint, {
        headers,
        data: { ids: [], version: 0 },
      })
    ).status(),
  ).toBe(409);
  const guest = await page.context().browser()!.newPage({ baseURL });
  try {
    await guest.goto("/");
    await expect(guest.locator(".landing-featured-list h3").first()).toHaveText(
      "Вассалитет",
    );
  } finally {
    await guest.close();
  }
  await page.reload();
  await trigger.click();
  await panel.getByRole("button", { name: "Снять все" }).click();
  await panel.getByRole("button", { name: "Отмена" }).click();
  await expect(titles.first()).toHaveText("Вассалитет");
  await trigger.click();
  await panel.getByRole("button", { name: "Снять все" }).click();
  await panel.getByRole("button", { name: "Сохранить" }).click();
  await expect(panel).not.toBeVisible();
  await expect(titles.first()).not.toHaveText("Вассалитет");
});
