import { test, expect } from "@playwright/test";

const symbols: Record<string, string> = {
  p: "plain",
  r: "path",
  s: "arcane",
  h: "hills",
  c: "crag",
  m: "mud",
  b: "bush",
  f: "forest",
  M: "mountain",
  w: "water",
  t: "bog",
};
const valley = [
  "MMccchpppffww",
  "Mcchhpppffwwt",
  "cchhpprpfwwtt",
  "hhppprpbfwwtp",
  "ffppprpppwwbf",
  "ffbprphhswwff",
  "pspprppppwwhf",
  "rrrrrrrrrrrrr",
  "bfpppbprppwwp",
  "ffpppprpmptww",
  "ffbppprpmmttw",
  "fbphhprpppbbt",
  "pphchhprpppff",
  "phccchprbsfff",
  "pccchhpprffff",
]
  .join("")
  .split("")
  .map((c) => symbols[c]);
test("HT-01 · ландшафт, соединения и общий слой", async ({ page }, info) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  const go = (label: string) => game.getByText(label, { exact: true }).click();
  const paint = (label: string) =>
    game.getByRole("button", { name: label, exact: true }).click();
  const tile = (key: string) => game.locator('[data-tile="' + key + '"]');
  const cell = (key: string) =>
    game.locator('polygon[data-cell-key="' + key + '"][data-terrain]');
  const load = (cells: string[], extra: string[] = []) =>
    game.locator("input[type=file]").setInputFiles({
      name: "ht.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ name: "Речная долина", cells, extra }),
      ),
    });
  const ready = async () => {
    await expect(game.locator('[data-ready="yes"]')).toHaveCount(195);
    await expect(tile("6,7").locator("[data-overlay]")).toHaveCount(1);
  };
  const shot = async (name: string) => {
    await page.mouse.move(7, 7);
    await page.screenshot({
      path: info.outputPath(name + ".png"),
      animations: "disabled",
      scale: "css",
    });
  };
  await go("Поле");
  await paint("Новое");
  await paint("Дорога");
  await cell("6,7").click();
  await expect(tile("6,7")).toHaveAttribute("data-road", "0");
  await cell("7,7").click();
  await expect(tile("6,7")).toHaveAttribute("data-road", "2");
  await expect(tile("7,7")).toHaveAttribute("data-road", "16");
  await paint("Отменить");
  await expect(tile("6,7")).toHaveAttribute("data-road", "0");
  await paint("Повторить");
  await expect(tile("6,7")).toHaveAttribute("data-road", "2");
  await paint("Равнина");
  await cell("7,7").click();
  await expect(tile("6,7")).toHaveAttribute("data-road", "0");
  await load(valley);
  await ready();
  const look = () =>
    game
      .locator("[data-tile]")
      .evaluateAll((els) =>
        els.map((e) => [
          e.getAttribute("data-texture"),
          e.getAttribute("data-road"),
        ]),
      );
  const original = await look();
  await paint("Сохранить");
  await page.reload();
  await go("Поле");
  await game.getByLabel("Мои поля").selectOption("0");
  await ready();
  expect(await look()).toEqual(original);
  await shot("editor");
  const grid = game.getByLabel("Настройки сетки");
  await grid.click();
  await game.getByRole("checkbox", { name: "Сетка" }).uncheck();
  await expect(game.locator("[data-grid-lines]")).toHaveAttribute(
    "stroke",
    /0%\)$/,
  );
  await grid.click();
  await shot("hidden");
  await grid.click();
  await game.getByRole("checkbox", { name: "Сетка" }).check();
  await grid.click();
  await go("Расстановка");
  await ready();
  expect(await look()).toEqual(original);
  await game
    .getByRole("button", { name: /Копейщик/i })
    .first()
    .click();
  await shot("deployment");
  await go("Сражение");
  await ready();
  await expect(game.getByText("Текущий ход", { exact: true })).toBeVisible();
  expect(await look()).toEqual(original);
  await shot("battle");
  await go("Поле");
  await page.setViewportSize({ width: 1366, height: 720 });
  await ready();
  await shot("small");
  const extra: string[] = [];
  for (let y = 0; y < 29; y++)
    for (let x = 0; x < 41; x++)
      if (x >= 13 || y >= 15) extra.push(x + "," + y);
  await load([...valley, ...extra.map((_, i) => valley[i % 195])], extra);
  await expect(game.locator('[data-ready="yes"]')).toHaveCount(1189);
  await paint("Центр");
  await expect(game.locator("[data-grid-lines]")).toBeVisible();
  await page.setViewportSize({ width: 1920, height: 1200 });
  await paint("Центр");
  await expect
    .poll(() =>
      cell("40,28").evaluate((el) => el.getBoundingClientRect().right),
    )
    .toBeLessThan(1920);
  await shot("large");
  expect(errors).toEqual([]);
});
test("HT-01 · недоступная текстура не блокирует поле", async ({ page }) => {
  await page.route("**/textures/settlement_01.webp", (r) => r.abort());
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  await game.getByText("Поле", { exact: true }).click();
  await game.getByRole("button", { name: "Поселение", exact: true }).click();
  const hit = game.locator('[data-cell-key="6,7"][data-terrain]');
  await hit.click();
  await expect(game.locator('[data-tile="6,7"]')).toHaveAttribute(
    "data-ready",
    "error",
  );
  await expect(game.locator('[data-tile="6,7"] polygon')).not.toHaveCSS(
    "fill",
    "none",
  );
  await game.getByRole("button", { name: "Лес", exact: true }).click();
  await hit.click();
  await expect(game.locator('[data-tile="6,7"]')).toHaveAttribute(
    "data-ready",
    "yes",
  );
});

test("HT-01 · альфа всех выходов дороги после растеризации", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "chromium",
    "Геометрия общая для обеих раскладок",
  );
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  await game.getByText("Поле", { exact: true }).click();
  const keys: string[] = [];
  for (let y = 0; y < 15; y++)
    for (let x = 0; x < 13; x++) keys.push(x + "," + y);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) if (x >= 13 || y >= 15) keys.push(x + "," + y);
  const roads = new Set<string>();
  for (let m = 0; m < 64; m++) {
    const x = (m % 8) * 4 + 2,
      y = Math.floor(m / 8) * 4 + 2;
    roads.add(x + "," + y);
    [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ].forEach(([dx, dy], i) => {
      if (m & (1 << i)) roads.add(x + dx + "," + (y + dy));
    });
  }
  const field = {
    name: "64 дороги",
    cells: keys.map((k) => (roads.has(k) ? "path" : "plain")),
    extra: keys.slice(195),
  };
  await game.locator("input[type=file]").setInputFiles({
    name: "masks.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(field)),
  });
  await expect(game.locator("[data-tile]")).toHaveCount(1024);
  const overlays = game.locator("[data-overlay]");
  await expect
    .poll(() =>
      overlays.evaluateAll(
        (nodes) =>
          new Set(nodes.map((x) => x.getAttribute("data-overlay"))).size,
      ),
    )
    .toBe(63);
  const bad = await overlays.evaluateAll(async (nodes) => {
    const unique = new Map(
      nodes.map((el) => [
        Number(el.getAttribute("data-overlay")),
        el.getAttribute("href")!,
      ]),
    );
    const failed: string[] = [];
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    for (const [mask, url] of unique) {
      const img = new Image();
      img.src = url;
      await img.decode();
      ctx.clearRect(0, 0, 512, 512);
      ctx.drawImage(img, 0, 0);
      for (let bit = 0; bit < 6; bit++) {
        const angle = ((bit - 1) * Math.PI) / 3;
        const alpha = ctx.getImageData(
          Math.round(256 + 214 * Math.cos(angle)),
          Math.round(256 + 214 * Math.sin(angle)),
          1,
          1,
        ).data[3];
        if (alpha > 127 !== Boolean(mask & (1 << bit)))
          failed.push(mask + "/" + bit);
      }
    }
    return failed;
  });
  expect(bad).toEqual([]);
});

test("HT-02 · берег и опушка обновляются при рисовании без сетки", async ({
  page,
}, info) => {
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  const button = (name: string) =>
    game.getByRole("button", { name, exact: true });
  const cell = (key: string) =>
    game.locator('polygon[data-cell-key="' + key + '"][data-terrain]');
  await game.getByText("Поле", { exact: true }).click();
  await button("Новое").click();
  const grid = game.getByLabel("Настройки сетки");
  await grid.click();
  await game.getByRole("checkbox", { name: "Сетка" }).uncheck();
  await grid.click();
  await button("Вода").click();
  await cell("6,7").click();
  const coast = game.locator("[data-shore]");
  await expect(coast).toHaveAttribute("data-shore", "6");
  const boundary = coast.locator("path").first();
  const lake = await boundary.getAttribute("d");
  await cell("7,7").click();
  await expect(coast).toHaveAttribute("data-shore", "10");
  await button("Отменить").click();
  await expect(boundary).toHaveAttribute("d", lake!);
  await button("Лес").click();
  await cell("5,7").click();
  await expect(game.locator("[data-fringe]")).toHaveCount(1);
  await button("Отменить").click();
  await expect(game.locator("[data-fringe]")).toHaveCount(0);
  await game
    .locator("input[type=file]")
    .setInputFiles({
      name: "valley.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ name: "Долина", cells: valley })),
    });
  await expect(game.locator('[data-ready="yes"]')).toHaveCount(195);
  await expect(game.locator("[data-fringe]")).toHaveCount(1);
  await expect(game.locator("[data-overlay]")).not.toHaveCount(0);
  await page.mouse.move(5, 5);
  await page.screenshot({
    path: info.outputPath("ht02.png"),
    animations: "disabled",
    scale: "css",
  });
  const center = cell("6,7");
  const width = (await center.boundingBox())!.width;
  if (await button("Приблизить").isVisible()) {
    await button("Приблизить").click();
    await button("Приблизить").click();
  } else {
    await center.hover();
    await page.mouse.wheel(0, -480);
  }
  await expect.poll(async () => (await center.boundingBox())!.width).toBeGreaterThan(width);
  await page.mouse.move(5, 5);
  await page.screenshot({
    path: info.outputPath("ht02-detail.png"),
    animations: "disabled",
    scale: "css",
  });
});
