import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("the turn office updates the state catalog, state page, and management panel", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !process.env.LOCAL_E2E || !process.env.E2E_ORDINARY,
    "Requires an ordinary on an isolated database",
  );
  const credentials = readFileSync(".local-credentials.txt", "utf8");
  const origin = new URL(baseURL!).origin;
  await page.goto("/manage/turns");
  await expect(page).toHaveURL("/login");
  await page
    .getByLabel("Логин или email", { exact: true })
    .fill(credentials.match(/Email: (.+)/)![1]);
  await page
    .getByLabel("Пароль", { exact: true })
    .fill(credentials.match(/Password: (.+)/)![1]);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL("/profile");
  await page.goto("/manage/turns");
  const start = page.getByRole("button", {
    name: "Создать календарь и начать первый ход",
  });
  if (await start.isVisible()) {
    await page.goto("/states");
    await expect(
      page.getByText("Игровая кампания ещё не началась"),
    ).toBeVisible();
    await page.goto("/manage/turns");
    await page.getByLabel("Начальный игровой год").fill("1230");
    await page.getByLabel("Реальных часов между сменами").fill("24");
    await page
      .getByLabel("Окончание первого хода (UTC)")
      .fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
    await start.click();
  }
  await expect(
    page.getByRole("complementary", { name: "Игровое время" }),
  ).toContainText("ХОД 1");
  await expect(
    page.getByRole("heading", { name: "Запланированный ход" }),
  ).toBeVisible();

  const stateResponse = await page.request.post("/api/states", {
    headers: { origin },
    data: {
      name: "Тест F‑08 " + randomUUID().slice(0, 8),
      shortName: "ТЕСТ",
      government: "Княжество",
      ruler: "Ада",
      capital: "Сарна",
      description: "",
    },
  });
  expect(stateResponse.status()).toBe(201);
  const { id } = await stateResponse.json();
  const activated = await page.request.patch(`/api/states/${id}`, {
    headers: { origin },
    data: { action: "status", status: "ACTIVE" },
  });
  expect(activated.ok()).toBe(true);
  for (const path of ["/states", `/states/${id}`, `/manage?state=${id}`]) {
    const response = await page.goto(path);
    expect(response?.ok()).toBe(true);
    await expect(
      page.getByRole("complementary", { name: "Игровое время" }),
    ).toContainText("ХОД 1");
  }
  await page.goto("/manage/turns");
  await page.getByRole("button", { name: "Приостановить смену ходов" }).click();
  await expect(
    page.getByText("Автоматическая смена приостановлена"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Возобновить смену ходов" }).click();
  await expect(
    page.getByText("Следующая смена", { exact: false }),
  ).toBeVisible();
});
