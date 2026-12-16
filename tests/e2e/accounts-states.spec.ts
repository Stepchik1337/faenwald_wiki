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
}, info) => {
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

  const denied = await page.request.get("/api/platform-search?q=роли");
  expect(denied.ok()).toBe(true);
  expect(await denied.text()).not.toContain("/manage");
  await page.getByRole("button", { name: "Поиск по платформе" }).click();
  await page.locator("#global-search").fill("создать государство");
  await expect(page.locator("#command-0")).toHaveAttribute(
    "href",
    "/states/new",
  );
  await page.keyboard.press("Enter");
  if (info.project.name === "chromium") {
    const viewport = page.viewportSize()!;
    await expect(
      page.getByRole("heading", { name: "Создать государство", exact: true }),
    ).toBeVisible();
    for (const [width, height] of [
      [360, 800],
      [768, 1024],
      [1024, 768],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath(`ux03-create-${width}.png`),
        fullPage: true,
      });
    }
    await page.setViewportSize(viewport);
  }
  await page.getByLabel("Название государства").fill("   ");
  await page.getByLabel("Краткое наименование").fill("Долина");
  await page.getByLabel("Форма правления").fill("Княжество");
  await page.getByLabel("Имя правителя").fill("Алев");
  await page.getByLabel("Столица").fill("Арден");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await expect(page.getByLabel("Название государства")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    page.getByText("Заполните поле.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Столица")).toHaveValue("Арден");
  await page.getByLabel("Название государства").fill("Долина " + handle);
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("несохранённые данные");
    await dialog.dismiss();
  });
  await page
    .getByRole("link", { name: "Мои государства", exact: false })
    .last()
    .click();
  await expect(page).toHaveURL("/states/new");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await expect(
    page.getByRole("heading", { name: "Долина " + handle }),
  ).toBeVisible();
  await expect(page.getByText("Черновик государства создан.")).toBeVisible();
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
    // Simulate an account switch on the same device without sharing authentication.
    const preference = await page.evaluate(() =>
      Object.entries(localStorage).find(([key]) =>
        key.startsWith("faenwald.state."),
      ),
    );
    expect(preference?.[1]).toBe(id);
    await stranger.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      preference!,
    );
    const lookup = stranger.waitForRequest(
      (req) => new URL(req.url()).pathname === "/api/platform-search",
    );
    await stranger.getByRole("button", { name: "Поиск по платформе" }).click();
    expect(new URL((await lookup).url()).searchParams.get("state")).toBe("");
    const forged = await other.request.get(
      "/api/platform-search?state=" + id + "&q=приказ",
    );
    expect(forged.ok()).toBe(true);
    expect(await forged.text()).not.toContain(id);
    expect(
      (
        await other.request.get("/api/platform-search", {
          headers: {
            "X-Context-Account": preference![0].slice("faenwald.state.".length),
          },
        })
      ).status(),
    ).toBe(409);
    await stranger.goto(statePath + "/orders/new");
    await expect(
      stranger.getByRole("textbox", { name: "Заголовок", exact: true }),
    ).toHaveCount(0);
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

test("ordinary can stage, cancel and save role permissions and filter the audit by login", async ({
  page,
  browser,
  baseURL,
}) => {
  test.skip(
    !process.env.E2E_ORDINARY,
    "Requires an ordinary on an isolated database",
  );
  const email = process.env.E2E_ADMIN_EMAIL!;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD!;
  const origin = new URL(baseURL!).origin;
  const suffix = randomUUID().slice(0, 8);
  const handle = "audit_" + suffix;
  const name = "Казначей " + suffix;

  await login(page, email, adminPassword);
  await expect(page).toHaveURL("/profile");
  await page.goto("/manage/roles");
  const createToggle = page
    .locator("summary:visible")
    .getByText("Создать роль", { exact: true });
  const createForm = page.locator("details").filter({ has: createToggle });
  await createToggle.click();
  await createForm
    .getByRole("textbox", { name: "Название", exact: true })
    .fill(name);
  await createForm
    .getByRole("textbox", { name: "Описание", exact: true })
    .fill("Доступ к сводкам");
  await createForm
    .getByRole("button", { name: "Создать роль", exact: true })
    .click();
  const role = page
    .locator(".game-role-card")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(
    role.getByText("Пользовательская роль · Пользователей: 0"),
  ).toBeVisible();
  await role.getByText("Редактировать роль", { exact: true }).click();
  await role.getByLabel("Описание").fill("Доступ к архиву и провинциям");
  await role.getByRole("button", { name: "Сохранить роль" }).click();
  await expect(role.locator(".game-description")).toHaveText(
    "Доступ к архиву и провинциям",
  );
  await role.getByText("Разрешения (0)", { exact: true }).click();

  const archive = role.getByRole("switch", {
    name: "Архивация статей",
    exact: true,
  });
  const provinces = role.getByRole("switch", {
    name: "Редактирование провинций",
  });
  await expect(
    role.getByRole("switch", { name: "Создание ролей" }),
  ).toBeDisabled();
  await archive.focus();
  await archive.press("Space");
  await provinces.check();
  const review = role.getByRole("region", { name: "Изменения разрешений" });
  await expect(review).toContainText("Архивация статей");
  await expect(review).toContainText("Редактирование провинций");
  await role.getByRole("button", { name: "Отменить изменения" }).click();
  await expect(archive).not.toBeChecked();
  await expect(provinces).not.toBeChecked();

  await role.getByLabel("Поиск разрешений").fill("провинций");
  await expect(archive).toHaveCount(0);
  await provinces.check();
  await role.getByLabel("Поиск разрешений").clear();
  await archive.check();
  await role.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(role.getByText("Разрешения (2)", { exact: true })).toBeVisible();
  await expect(archive).toBeChecked();
  await expect(provinces).toBeChecked();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
  await archive.uncheck();
  await provinces.uncheck();
  await expect(review).toContainText("Будут отозваны");
  await role.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(role.getByText("Разрешения (0)", { exact: true })).toBeVisible();

  const context = await browser.newContext({ baseURL });
  try {
    expect(
      (
        await context.request.post("/api/register", {
          headers: { origin },
          data: { login: handle, password, confirmation: password },
        })
      ).status(),
    ).toBe(201);
    const player = await context.newPage();
    await login(player, handle);
    await expect(player).toHaveURL("/profile");
    const result = await context.request.post("/api/states", {
      headers: { origin },
      data: {
        name: "Земля " + suffix,
        shortName: "Земля",
        government: "Княжество",
        ruler: "Алев",
        capital: "Арден",
        description: "",
      },
    });
    expect(result.status()).toBe(201);
  } finally {
    await context.close();
  }

  await page.goto("/manage#audit");
  const audit = page.locator("#audit");
  await audit.getByLabel("Поиск по игровому логину").fill(handle);
  await expect(audit.getByRole("option", { name: handle })).toHaveCount(1);
  await audit
    .getByRole("combobox", { name: "Пользователь", exact: true })
    .selectOption({ label: handle });
  await audit
    .getByRole("combobox", { name: "Связь с пользователем" })
    .selectOption("actor");
  await audit
    .getByRole("combobox", { name: "Тип события" })
    .selectOption("state.create");
  await audit
    .getByLabel("Дата (UTC)")
    .fill(new Date().toISOString().slice(0, 10));
  await audit.getByRole("button", { name: "Найти" }).click();
  await expect(page).toHaveURL(/[?&]action=state.create/);
  const event = audit.getByRole("rowheader", {
    name: "Создание государства · " + handle,
  });
  await expect(event).toBeVisible();
  await expect(audit.getByRole("rowheader")).toHaveCount(1);
  await expect(
    audit.getByRole("link", { name: "Земля " + suffix }),
  ).toBeVisible();
  await audit.getByRole("link", { name: "Сбросить фильтры" }).click();
  await expect(
    audit.getByRole("combobox", { name: "Пользователь", exact: true }),
  ).toHaveValue("");
});

test("player keeps the section across states and can cancel a dirty switch", async ({
  page,
  baseURL,
}, info) => {
  test.skip(!process.env.LOCAL_E2E, "Isolated accounts only");
  const origin = new URL(baseURL!).origin;
  const loginName = "realm_" + randomUUID().slice(0, 8);
  const headers = { origin };
  expect(
    (
      await page.request.post("/api/register", {
        headers,
        data: { login: loginName, password, confirmation: password },
      })
    ).ok(),
  ).toBe(true);
  await login(page, loginName);
  await expect(page).toHaveURL("/profile");
  await expect(page.getByText(/Нет доступных государств/)).toBeVisible();
  const ids: string[] = [];
  for (const name of ["Княжество Северных Марок", "Вольный город Арден"]) {
    const res = await page.request.post("/api/states", {
      headers,
      data: {
        name,
        shortName: "Марка",
        government: "Княжество",
        ruler: "Ада",
        capital: "Арден",
        description: "",
      },
    });
    expect(res.status()).toBe(201);
    ids.push((await res.json()).id);
  }
  async function layouts(name: string) {
    if (info.project.name !== "chromium") return;
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: width < 600 ? 840 : 960 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      if (width === 390 || width === 1440)
        await page.screenshot({
          path: info.outputPath("ux04-" + name + "-" + width + ".png"),
          fullPage: true,
        });
    }
  }
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Княжество Северных Марок", exact: true }),
  ).toBeVisible();
  await layouts("profile");
  const hub = page.getByRole("navigation", { name: "Каталог государств" });
  expect(
    await hub
      .getByRole("link")
      .evaluateAll((links) => links.map((a) => a.getAttribute("aria-label"))),
  ).toEqual([
    "Каталог",
    "Мои государства",
    "Справочник реформ",
    "Мировая статистика",
  ]);
  await hub.getByRole("link", { name: "Каталог", exact: true }).click();
  await expect(page).toHaveURL("/states");
  await expect(page.locator(".state-records")).toContainText(
    "Княжество Северных Марок",
  );
  await layouts("catalog");
  await page.getByLabel("Название или столица").fill("сЕВерных");
  await page.getByLabel("Статус государства").selectOption("DRAFT");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(page).toHaveURL(/status=DRAFT/);
  await expect(page.locator(".state-records")).not.toContainText(
    "Вольный город Арден",
  );
  await expect(page.locator(".state-records")).toContainText(
    "Княжество Северных Марок",
  );
  await hub.getByRole("link", { name: "Мировая статистика" }).click();
  await expect(page).toHaveURL("/states/analytics");
  await hub.getByRole("link", { name: "Мои государства" }).click();
  await expect(page).toHaveURL("/profile#my-states");
  await expect(page.locator("#my-states")).toContainText("Вольный город Арден");
  if (await page.locator(".platform-toggle").isVisible())
    await page.locator(".platform-toggle").click();
  await page
    .locator(".platform-nav")
    .getByRole("link", { name: "Профиль", exact: true })
    .click();
  await expect(page).toHaveURL("/profile");
  await page.getByRole("button", { name: "Поиск по платформе" }).click();
  await page.locator("#global-search").fill("Написать приказ");
  await expect(page.locator("#command-0")).toContainText(
    "Выберите государство",
  );
  await page.keyboard.press("Enter");
  await expect(page.locator("#command-0")).toContainText("Вольный город Арден");
  await expect(page.locator("#commands .state-seal")).toHaveText(["В", "К"]);
  await page.screenshot({ path: info.outputPath("ux06-picker.png") });
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("textbox", { name: "Заголовок", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(ids[1] + "/orders/new"));
  await page.goto("/profile");
  await page.keyboard.press("Control+k");
  await page.locator("#global-search").fill("Создать приказ");
  await expect(page.locator("#command-0")).toHaveAttribute(
    "href",
    "/states/" + ids[1] + "/orders/new",
  );
  await page
    .getByRole("button", { name: "Сменить государство · Составить приказ" })
    .click();
  await expect(page.locator("#command-1")).toContainText(
    "Княжество Северных Марок",
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page
    .getByRole("link", { name: "Княжество Северных Марок", exact: true })
    .click();
  const nav = page.getByRole("navigation", { name: "Разделы государства" });
  await expect(nav).toBeVisible();
  await expect(page.locator('a[href="/manage"]')).toHaveCount(0);
  await layouts("overview");
  await page.keyboard.press("Meta+k");
  await page.locator("#global-search").fill("экономика");
  await expect(page.locator("#command-0")).toHaveAttribute(
    "href",
    "/states/" + ids[0] + "?module=economy",
  );
  await expect(
    page.locator('#commands [href="/states/calculator"]'),
  ).toHaveCount(0);
  await expect(page.locator('#commands [href="/help#economy"]')).toBeVisible();
  await page.locator("#global-search").fill("Калькулятор");
  await expect(page.locator("#command-0")).toHaveAttribute(
    "href",
    "/states/" + ids[0] + "?module=economy",
  );
  await page.screenshot({ path: info.outputPath("ux06-economy.png") });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/states/" + ids[0] + "?module=economy");
  for (const [label, name] of [
    ["Канцелярия", "orders"],
    ["Игровые модификаторы", "effects"],
    ["Отчётность", "reports"],
    ["Управление", "settings"],
    ["Экономика", "economy"],
  ]) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await layouts(name);
  }
  await page.getByRole("button", { name: "Экономика", exact: true }).click();
  const population = page
    .getByRole("region", { name: "Домен", exact: true })
    .getByLabel("Население", { exact: true });
  await population.fill("3120");
  await expect(
    page.getByText(/Локальный черновик в этой вкладке/),
  ).toBeVisible();
  await page.locator(".player-context summary:visible").click();
  const second = page
    .locator(".player-context")
    .getByRole("link", { name: /Вольный город/ });
  page.once("dialog", (d) => d.dismiss());
  await second.click();
  await expect(population).toHaveValue("3120");
  page.once("dialog", (d) => d.accept());
  await second.click();
  await expect(page).toHaveURL("/states/" + ids[1] + "?module=economy");
  await nav.getByRole("link", { name: "Отчётность" }).click();
  await expect(page).toHaveURL("/states/" + ids[1] + "/reports");
  const toggle = page.locator(".player-context summary:visible");
  if (!(await page.locator(".player-context details[open]").count()))
    await toggle.click();
  await page
    .locator(".player-context")
    .getByRole("link", { name: /Княжество Северных/ })
    .click();
  await expect(page).toHaveURL("/states/" + ids[0] + "/reports");
  await nav.getByRole("link", { name: "Экономика" }).click();
  await page.getByRole("button", { name: "Экономика", exact: true }).click();
  await expect(population).toHaveValue("3120");
  page.once("dialog", (d) => d.accept());
  await page.locator(".global-bar .brand:visible").click();
  await expect(page).toHaveURL("/");
});
