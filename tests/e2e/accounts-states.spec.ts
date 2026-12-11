import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

const password = "local-e2e-account-only";

async function login(page: Page, handle: string, value = password) {
  await page.goto("/login");
  await page.getByLabel("Логин или email", { exact: true }).fill(handle);
  await page.getByLabel("Пароль", { exact: true }).fill(value);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
}

test("a player can register, save a state, log out and reload private data", async ({
  page,
  browser,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const handle = "state_" + randomUUID().slice(0, 12);
  await page.goto("/register");
  await page.getByLabel("Логин", { exact: true }).fill(handle);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByLabel("Подтверждение пароля").fill(password);
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(page).toHaveURL("/login");

  const duplicate = await page.request.post("/api/register", {
    headers: { origin },
    data: { login: handle.toUpperCase(), password, confirmation: password },
  });
  expect(duplicate.status()).toBe(400);
  expect(await duplicate.text()).toContain("Логин уже занят");

  await login(page, handle, "incorrect");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Не удалось войти",
  );
  await login(page, handle);
  await expect(page).toHaveURL("/profile");
  await expect(page.getByRole("main")).toContainText(handle);
  await expect(page.getByRole("main")).toContainText("Игрок");

  await page
    .getByRole("link", { name: "Создать государство", exact: true })
    .click();
  await page.getByLabel("Название государства").fill("Долина " + handle);
  await page.getByLabel("Краткое наименование").fill("Долина");
  await page.getByLabel("Форма правления").fill("Княжество");
  await page.getByLabel("Имя правителя").fill("Алев");
  await page.getByLabel("Столица").fill("Арден");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await expect(
    page.getByRole("heading", { name: "Долина " + handle }),
  ).toBeVisible();
  const statePath = new URL(page.url()).pathname;
  const id = statePath.split("/").pop()!;
  const api = "/api/states/" + id + "/economy";

  await page
    .getByRole("navigation", { name: "Разделы государства" })
    .getByRole("link", { name: "Экономика" })
    .click();
  await page.getByRole("button", { name: "Экономика", exact: true }).click();
  await page
    .getByRole("region", { name: "Домен", exact: true })
    .getByLabel("Население", { exact: true })
    .fill("15000");
  await expect(
    page.getByText("Есть несохранённые изменения", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Сохранить показатели" }).click();
  await expect(
    page.getByText("Изменения сохранены", { exact: false }),
  ).toBeVisible();
  const saved = await (await page.request.get(api)).json();
  expect(saved).toMatchObject({
    version: 2,
    input: { domain: { population: 15000 }, treasury: { opening: 0 } },
  });
  const conflict = await page.request.put(api, {
    headers: { origin },
    data: { input: saved.input, version: 1 },
  });
  expect(conflict.status()).toBe(409);
  expect(
    (
      await page.request.put(api, { data: { input: saved.input, version: 2 } })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.patch("/api/game-admin", {
        headers: { origin },
        data: { kind: "role", userId: id, role: "ADMIN", grant: true },
      })
    ).status(),
  ).toBe(403);

  const other = await browser.newContext({ baseURL });
  try {
    expect((await other.request.get(api)).status()).toBe(403);
    const outsider = "state_" + randomUUID().slice(0, 12);
    expect(
      (
        await other.request.post("/api/register", {
          headers: { origin },
          data: { login: outsider, password, confirmation: password },
        })
      ).ok(),
    ).toBe(true);
    const stranger = await other.newPage();
    await login(stranger, outsider);
    await expect(stranger).toHaveURL("/profile");
    expect((await other.request.get(api)).status()).toBe(404);
    expect(
      (
        await other.request.put(api, {
          headers: { origin },
          data: { input: saved.input, version: 2 },
        })
      ).status(),
    ).toBe(403);
  } finally {
    await other.close();
  }

  await page.locator(".account-menu summary").click();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await expect(page).toHaveURL("/");
  expect((await page.request.get(api)).status()).toBe(403);
  await login(page, handle);
  await expect(page).toHaveURL("/profile");
  await page.getByRole("link", { name: "Долина " + handle }).click();
  const facts = page.getByRole("region", { name: "Экономические показатели" });
  await expect(facts).toContainText(/15\s000/);
  await expect(
    facts
      .getByText("Текущая казна", { exact: true })
      .locator("..")
      .getByText("0", { exact: true }),
  ).toBeVisible();
});

test("administrator can suspend access and old sessions remain revoked", async ({
  page,
  browser,
  baseURL,
}) => {
  test.skip(
    !process.env.LOCAL_E2E,
    "Requires an isolated database and local administrator",
  );
  const { readFile } = await import("node:fs/promises");
  const local = await readFile(".local-credentials.txt", "utf8");
  const adminLogin = local.match(/Email: (.+)/)![1];
  const adminPassword = local.match(/Password: (.+)/)![1];
  const origin = new URL(baseURL!).origin;
  const handle = "rbac_" + randomUUID().slice(0, 12);
  await page.request.post("/api/register", {
    headers: { origin },
    data: { login: handle, password, confirmation: password },
  });
  await login(page, adminLogin, adminPassword);
  await expect(page).toHaveURL("/profile");
  await page.goto("/manage/users?q=" + handle);
  await page.getByRole("link", { name: handle, exact: true }).click();
  await expect(page.getByRole("heading", { name: handle })).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;
  const other = await browser.newContext({ baseURL });
  try {
    const player = await other.newPage();
    await login(player, handle);
    await expect(player).toHaveURL("/profile");
    await player.goto("/manage/users");
    await expect(
      player.getByRole("heading", { name: "Пользователи", exact: true }),
    ).toHaveCount(0);
    const mutate = async (suspended: boolean) =>
      page.request.patch("/api/game-admin", {
        headers: { origin },
        data: { kind: "suspend", userId: id, suspended },
      });
    expect((await mutate(true)).ok()).toBe(true);
    await player.goto("/profile");
    await expect(player).toHaveURL("/login");
    expect((await mutate(false)).ok()).toBe(true);
    await player.goto("/profile");
    await expect(player).toHaveURL("/login");
    await login(player, handle);
    await expect(player).toHaveURL("/profile");
  } finally {
    await other.close();
  }
});
