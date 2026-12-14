import { test, expect } from "@playwright/test";
test("BTL-RULES · Ординарий, лаборатория и обновление редакций", async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    !process.env.BATTLE_RULES_FIXTURE || baseURL !== "http://127.0.0.1:3177",
    "Только отдельная локальная база",
  );
  test.setTimeout(110000);
  const auth = page.request;
  const csrfToken = (await (await auth.get("/api/auth/csrf")).json()).csrfToken;
  await auth.post("/api/auth/callback/credentials", {
    form: {
      csrfToken,
      login: "rules@faenwald.local",
      password: process.env.BATTLE_RULES_FIXTURE!,
      json: "true",
    },
  });
  expect((await auth.get("/api/battle-identity")).ok()).toBe(true);
  await page.goto("/manage/battle-rules");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const shot = (name: string) =>
    page.screenshot({
      path: info.outputPath("rules-" + name + ".png"),
      fullPage: true,
    });
  await click("Отряды");
  await expect(
    page.getByText("Тяжёлая кавалерия", { exact: true }).first(),
  ).toBeVisible();
  await shot("catalog");
  await click("Параметры");
  await page.getByLabel("База морали от атаки", { exact: false }).fill("60");
  await page.getByLabel("Ослабление", { exact: true }).selectOption("true");
  await click("Лаборатория");
  await expect(page.getByText(/37 здоровья/).first()).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot("lab");
  const tab = page.waitForEvent("popup");
  await click("Тестовый бой с черновиком ↗");
  const preview = await tab;
  await expect(
    preview.getByRole("button", { name: /Устав · тест/ }),
  ).toBeVisible();
  await preview.close();
  if (info.project.name === "mobile") return;
  await expect(
    page.getByRole("button", { name: "Опубликовать", exact: true }),
  ).toBeEnabled();
  page.on("dialog", (d) => d.accept());
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && r.url().endsWith("/api/battle-rules"),
  );
  await click("Опубликовать");
  const post = await response;
  expect(post.ok(), await post.text()).toBe(true);
  const id = (await post.json()).id;
  await expect(page.getByText("№ " + id, { exact: true })).toBeVisible();
  await shot("overview");
  const origin = "http://127.0.0.1:8787";
  async function room(data: object) {
    const response = await auth.post(origin + "/api/battle-room", {
      headers: { origin },
      data: { v: 1, ...data },
    });
    expect(response.ok(), (await response.text()).slice(0, 100)).toBe(true);
    return response.json();
  }
  const create = { type: "create", scenario: "melee-lock", side: "blue" };
  const before = await room(create);
  expect(before.state.system.edition.id).toBe(id);
  const { rules } = await (await auth.get("/api/battle-rules")).json();
  rules.params.boost++;
  const publish = await auth.post("/api/battle-rules", {
    headers: { origin: baseURL! },
    data: {
      rules,
      publish: true,
      revision: id,
      reason: "Только локальная проверка",
    },
  });
  expect(publish.ok()).toBe(true);
  expect(
    (await room({ type: "sync", room: before.room })).state.system.edition.id,
  ).toBe(id + 1);
  expect((await room(create)).state.system.edition.id).toBe(id + 1);
  await page.getByLabel("База морали от атаки", { exact: false }).fill("65");
  await click("Опубликовать");
  await expect(
    page.getByRole("heading", { name: "Появилась редакция № " + (id + 1) }),
  ).toBeVisible();
  await expect(
    page.getByLabel("База морали от атаки", { exact: false }),
  ).toHaveValue("65");
  await click("↶ Назад");
  await expect(
    page.getByLabel("База морали от атаки", { exact: false }),
  ).toHaveValue("60");
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  await game.getByText("Сражение", { exact: true }).click();
  await expect(
    game.getByRole("button", { name: new RegExp("Устав № " + (id + 1)) }),
  ).toBeVisible();
  await shot("battle");
});
