import { test, expect } from "@playwright/test";

test("anonymous users cannot manage the registry", async ({ page }) => {
  await page.goto("/manage/provinces");
  await expect(page).toHaveURL(/\/login/);
  const response = await page.request.post("/api/manage/provinces", {
    data: { action: "import" },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.status()).toBe(403);
});

test("local registry rename reaches the map via the original island ID", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !process.env.MAP_TEST_PASSWORD ||
      !baseURL ||
      !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Requires a dedicated local MAP-03 database",
  );
  await page.goto("/login");
  await page
    .getByLabel("Логин или email", { exact: true })
    .fill("map03@example.test");
  await page
    .getByLabel("Пароль", { exact: true })
    .fill(process.env.MAP_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL("/profile");
  await page.goto("/manage/provinces");
  const denied = await page.request.post("/api/manage/provinces", {
    data: { action: "import" },
    headers: { Origin: "https://untrusted.invalid" },
  });
  expect(denied.status()).toBe(403);
  await page.getByText("Импортировать v2").click();
  await expect(page.getByText(/Добавлено провинций/)).toBeVisible();
  await page.getByLabel("ID, название или вариант названия").fill("266");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await page.waitForURL(/q=266/);
  await page.locator("tbody a").first().click();
  const heading = page.getByText(/^Провинция №266 · Версия/);
  const first = Number((await heading.innerText()).split(" ").at(-1));
  const name = "Проверка " + Date.now();
  await page.getByLabel("Название", { exact: true }).fill(name);
  await page.getByLabel("ID открытой статьи").fill("FW-ART-000002");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(
    page.getByText("Провинция №266 · Версия " + (first + 1), { exact: true }),
  ).toBeVisible();
  await page.goto("/map");
  await page.getByRole("button", { name: "Области", exact: true }).click();
  await page.getByLabel("ID области").fill("420");
  await page.getByText("Найти", { exact: true }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText("Статья вики ↗")).toHaveAttribute(
    "href",
    /^\/a\/FW-ART-000002\//,
  );
});
