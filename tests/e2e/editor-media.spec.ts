import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
async function login(page: Page) {
  const local = process.env.LOCAL_E2E
    ? await readFile(".local-credentials.txt", "utf8")
    : "";
  await page.goto("/login");
  await page
    .getByLabel("Логин или email", { exact: true })
    .fill(process.env.E2E_ADMIN_EMAIL || local.match(/Email: (.+)/)![1]);
  await page
    .getByLabel("Пароль", { exact: true })
    .fill(process.env.E2E_ADMIN_PASSWORD || local.match(/Password: (.+)/)![1]);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL("/profile");
}
async function select(area: Locator, word: string) {
  await area.evaluate(async (node, word) => {
    await new Promise<void>((ready) => requestAnimationFrame(() => ready()));
    const el = node as HTMLTextAreaElement;
    const start = el.value.indexOf(word);
    if (start < 0) throw new Error("Text not found");
    el.focus();
    el.setSelectionRange(start, start + word.length);
    await new Promise<void>((ready) => requestAnimationFrame(() => ready()));
  }, word);
}
test("selection formatting and image editing work in the main editor and published article", async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    !process.env.LOCAL_E2E && !process.env.E2E_ADMIN_PASSWORD,
    "Admin credentials required",
  );
  test.setTimeout(90000);
  await page.route("https://images.example.test/**", (route) =>
    route.fulfill({
      status: route.request().url().includes("missing") ? 404 : 200,
      contentType: route.request().url().includes("missing")
        ? "text/plain"
        : "image/svg+xml",
      body: route.request().url().includes("missing")
        ? "Not found"
        : '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#ac966d"/><path d="M0 450 250 150 420 340 550 180 800 450" fill="#202125"/></svg>',
    }),
  );
  await login(page);
  const result = await (
    await page.request.get("/api/search?q=" + encodeURIComponent("Баронство"))
  ).json();
  const source = result.articles.find(
    (a: { content: { title: string } }) => a.content.title === "Баронство",
  );
  await page.goto("/categories/" + source.content.categoryId);
  await page
    .getByRole("button", { name: "Создать статью", exact: true })
    .click();
  const dialog = page.getByRole("dialog"),
    area = dialog.getByLabel("Текст статьи", { exact: true });
  let recordId: string | undefined;
  try {
    await dialog
      .getByLabel("Название статьи", { exact: true })
      .fill("Тест Playwright изображения " + Date.now());
    await dialog.getByRole("button", { name: /Исходный текст/ }).click();
    await area.fill("Учебный заголовок\n\nВажное слово. Далее обычный текст.");
    await select(area, "Учебный заголовок");
    await dialog
      .getByRole("button", { name: "Заголовок", exact: true })
      .click();
    await expect(area).toHaveValue(
      "## Учебный заголовок\n\nВажное слово. Далее обычный текст.",
    );
    await select(area, "Важное");
    await dialog.getByRole("button", { name: "Жирный", exact: true }).click();
    await expect(area).toHaveValue(/\*\*Важное\*\*/);
    await dialog
      .getByRole("button", { name: "Отменить изменение", exact: true })
      .click();
    await expect(area).not.toHaveValue(/\*\*Важное\*\*/);
    await area.press("ControlOrMeta+y");
    await expect(area).toHaveValue(/\*\*Важное\*\*/);
    await select(area, "слово");
    await area.press("ControlOrMeta+i");
    await expect(area).toHaveValue(/\*слово\*/);
    const body =
      "Продолжение учебного текста рядом с иллюстрацией. Этот абзац должен обтекать изображение и продолжаться под ним. ".repeat(
        18,
      );
    await area.fill("## Учебный заголовок\n\nДо изображения. " + body);
    await area.evaluate((node) => {
      const el = node as HTMLTextAreaElement;
      el.focus();
      el.setSelectionRange(
        el.value.indexOf("Продолжение"),
        el.value.indexOf("Продолжение"),
      );
    });
    await dialog
      .getByRole("button", { name: "Изображение", exact: true })
      .click();
    const panel = dialog.getByRole("region", {
      name: "Вставка и настройка изображений",
    });
    await panel
      .getByLabel("Ссылка на изображение", { exact: true })
      .fill("javascript:alert(1)");
    await panel
      .getByLabel("Описание изображения", { exact: true })
      .fill("Учебная иллюстрация");
    await expect(
      panel.getByRole("button", { name: "Вставить изображение", exact: true }),
    ).toBeDisabled();
    await panel
      .getByLabel("Ссылка на изображение", { exact: true })
      .fill("https://images.example.test/missing.png");
    await expect(panel).toContainText("Не удалось загрузить изображение");
    await panel
      .getByLabel("Ссылка на изображение", { exact: true })
      .fill("https://images.example.test/photo.png");
    await panel
      .getByLabel("Подпись под изображением", { exact: true })
      .fill("Учебная подпись");
    await expect(panel.locator("img")).toBeVisible();
    await panel
      .getByRole("button", { name: "Слева, текст справа", exact: true })
      .click();
    await panel.getByRole("button", { name: "Маленькое", exact: true }).click();
    await panel
      .getByRole("button", { name: "Вставить изображение", exact: true })
      .click();
    await expect(area).toBeEditable();
    await expect(area).toHaveValue(new RegExp(body.slice(0, 35)));
    expect(await area.inputValue()).toContain("До изображения.");
    expect((await area.inputValue()).split("fw-image:")).toHaveLength(2);
    await dialog
      .getByRole("button", { name: "Посмотреть", exact: true })
      .click();
    const image = dialog.locator(".composer-preview .article-image");
    await expect(image).toHaveCSS(
      "float",
      testInfo.project.name === "mobile" ? "none" : "left",
    );
    await expect(image.locator(".article-image-caption")).toHaveText(
      "Учебная подпись",
    );
    await expect(image.locator("img")).toHaveJSProperty("naturalWidth", 800);
    if (testInfo.project.name !== "mobile") {
      const flow = await dialog
        .locator(".composer-preview .prose>p")
        .filter({ hasText: "Продолжение учебного текста" })
        .evaluate((el) => {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const text = walker.nextNode()!;
          const first = document.createRange(),
            last = document.createRange();
          first.setStart(text, 0);
          first.setEnd(text, 1);
          last.setStart(text, text.textContent!.length - 1);
          last.setEnd(text, text.textContent!.length);
          const img = el
            .parentElement!.querySelector("img")!
            .getBoundingClientRect();
          return {
            beside: first.getBoundingClientRect().left >= img.right,
            below: last.getBoundingClientRect().top >= img.bottom,
          };
        });
      expect(flow).toEqual({ beside: true, below: true });
    }
    await image
      .getByRole("button", {
        name: "Открыть изображение: Учебная иллюстрация",
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Учебная иллюстрация", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(1);
    await dialog.getByRole("button", { name: "Написать", exact: true }).click();
    await expect(area.locator(".article-image img")).toBeVisible();
    await dialog.getByRole("button", { name: /Исходный текст/ }).click();
    await dialog
      .getByRole("button", { name: "Изображение", exact: true })
      .click();
    await panel
      .getByRole("group", { name: "Изображения в этой статье" })
      .getByRole("button", { name: "Учебная иллюстрация", exact: true })
      .click();
    await panel
      .getByRole("button", { name: "Справа, текст слева", exact: true })
      .click();
    await panel.getByRole("button", { name: "Среднее", exact: true }).click();
    await panel
      .getByRole("button", { name: "Применить изменения", exact: true })
      .click();
    expect((await area.inputValue()).split("fw-image:")).toHaveLength(2);
    await expect(area).toHaveValue(/fw-image:right:medium/);
    await dialog.getByText("Тип, теги и публикация", { exact: true }).click();
    await dialog.getByLabel("Демонстрационный материал").check();
    await dialog
      .getByRole("button", { name: "Опубликовать", exact: true })
      .click();
    await expect(dialog.locator(".composer-notice")).toContainText(
      "Статья опубликована",
    );
    recordId = (await dialog
      .getByRole("link", { name: "Полный редактор", exact: true })
      .getAttribute("href"))!
      .split("/")
      .at(-1);
    const record = await (
      await page.request.get("/api/admin/articles/" + recordId)
    ).json();
    const exported = await (
      await request.get("/api/export?article=" + record.public_id)
    ).text();
    expect(exported).toContain("fw-image:right:medium:");
    expect(exported).toContain(body);
    await dialog.getByRole("link", { name: "Открыть статью →" }).click();
    await expect(
      page.locator(
        ".wiki-article>.prose .article-image.image-right.image-medium",
      ),
    ).toBeVisible();
    await expect(
      page.locator(".wiki-article>.prose .article-image-caption"),
    ).toHaveText("Учебная подпись");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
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
test("dark-only interface, image guide and selection formatting in the full editor", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("theme", "light"));
  await page.goto("/");
  await expect(
    page.getByRole("button", {
      name: /Светлая тема|Тёмная тема|Переключить тему/,
    }),
  ).toHaveCount(0);
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe(null);
  test.skip(
    !process.env.LOCAL_E2E && !process.env.E2E_ADMIN_PASSWORD,
    "Admin credentials required",
  );
  await login(page);
  await page.goto("/admin/guide");
  await page
    .getByRole("button", { name: /Картинки: вставка, размер и обтекание/ })
    .click();
  await expect(page.locator(".guide-topic")).toContainText(
    "Слева, текст справа",
  );
  await expect(page.locator(".guide-topic")).toContainText("по прямой ссылке");
  await page.goto("/admin/new");
  await expect(
    page.getByRole("heading", { name: "Новая статья", exact: true }),
  ).toBeVisible();
  const area = page.getByLabel("Текст статьи", { exact: true });
  await area.fill("Новый заголовок");
  await area.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Заголовок", exact: true }).click();
  await expect(area.locator("h2")).toHaveText("Новый заголовок");
  await area.press("ControlOrMeta+z");
  await expect(area.locator("p")).toHaveText("Новый заголовок");
  await area.press("ControlOrMeta+a");
  await page.getByLabel("Шрифт", { exact: true }).selectOption("kurale");
  await page.getByLabel("Цвет текста", { exact: true }).fill("#ebaa55");
  await expect(area.locator('[data-script="kurale"]')).toHaveCSS(
    "color",
    "rgb(235, 170, 85)",
  );
  await area.press("End");
  await page.getByRole("button", { name: "Изображение", exact: true }).click();
  await page
    .locator('.image-panel input[type="file"]')
    .setInputFiles({
      name: "Герб.png",
      mimeType: "image/png",
      buffer: await page.screenshot(),
    });
  await expect(page.locator(".image-panel img")).toBeVisible();
  await page
    .getByRole("button", { name: "Вставить изображение", exact: true })
    .click();
  await expect(area.locator(".image-left img")).toBeVisible();
  await page.getByRole("button", { name: "Предпросмотр", exact: true }).click();
  await expect(
    page.locator('.manuscript-preview [data-script="kurale"]'),
  ).toHaveCSS("color", "rgb(235, 170, 85)");
  await expect(page.locator(".manuscript-preview img")).toBeVisible();
});
