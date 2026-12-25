import { test, expect } from "@playwright/test";
import sharp from "sharp";
test("MAP-00 original, layers and navigation", async ({ page }, info) => {
  await page.goto("/map");
  const frame = page.getByRole("region", { name: "Карта Фенвальда" });
  const ready = async () =>
    expect
      .poll(() =>
        frame
          .locator("img")
          .evaluateAll((images) =>
            images.every((i) => (i as HTMLImageElement).naturalWidth > 0),
          ),
      )
      .toBe(true);
  await ready();
  await expect(frame.locator('img[src*="reference-"]')).toHaveCount(0);
  await expect(frame.locator('img[src$="province-mask.png"]')).toHaveCount(1);
  await page.screenshot({
    path: info.outputPath("provinces.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Границы" }).click();
  await page.getByText("Целиком", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Уменьшить" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("world.png"), fullPage: true });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByText("1:1", { exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "100%" }),
  ).toBeVisible();
  await ready();
  if (info.project.name === "chromium") {
    const tile = frame.locator('img[src$="physical-2048-2048.png"]');
    await frame.scrollIntoViewIfNeeded();
    const box = (await tile.boundingBox())!;
    expect(box.width).toBe(1024);
    const png = await page.screenshot({
      clip: { x: box.x - 16, y: box.y - 16, width: 32, height: 32 },
    });
    const parts = [];
    for (const y of [1024, 2048])
      for (const x of [1024, 2048])
        parts.push({
          left: x === 1024 ? 0 : 16,
          top: y === 1024 ? 0 : 16,
          input: await sharp(
            "public/world-map/physical-" + x + "-" + y + ".png",
          )
            .extract({
              left: x === 1024 ? 1008 : 0,
              top: y === 1024 ? 1008 : 0,
              width: 16,
              height: 16,
            })
            .png()
            .toBuffer(),
        });
    const expected = await sharp({
      create: { width: 32, height: 32, channels: 3, background: "black" },
    })
      .composite(parts)
      .removeAlpha()
      .raw()
      .toBuffer();
    expect(
      (await sharp(png).removeAlpha().raw().toBuffer()).equals(expected),
    ).toBe(true);
  }
  await expect(
    frame.getByRole("img", { name: "Физическая карта Фенвальда" }),
  ).toBeVisible();
  await ready();
  const img = frame.getByRole("img");
  const x = (await img.boundingBox())!.x;
  await frame.press("ArrowRight");
  await expect.poll(async () => (await img.boundingBox())!.x).toBe(x - 80);
  await frame.press("Home");
  await expect(frame.locator("img")).toHaveCount(1);
});
test("MAP-00 missing raster can be retried", async ({ page }) => {
  await page.route("**/province-mask.png", (r) => r.abort(), { times: 1 });
  await page.goto("/map");
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect
    .poll(() =>
      page
        .locator('img[src$="province-mask.png"]')
        .evaluate((i) => (i as HTMLImageElement).naturalWidth),
    )
    .toBe(4381);
  await expect
    .poll(() =>
      page
        .getByRole("img", { name: "Мир Фенвальда с границами" })
        .evaluate((i) => (i as HTMLImageElement).naturalWidth),
    )
    .toBe(1096);
});

test("MAP-01 full viewport and shared island selection", async ({ page }) => {
  await page.goto("/map");
  await expect(page.locator(".sidebar,footer")).toHaveCount(0);
  const frame = page.getByRole("region", { name: "Карта Фенвальда" });
  const header = await page.locator("header.global-bar").boundingBox();
  const viewport = page.viewportSize()!;
  await expect
    .poll(() => frame.boundingBox())
    .toEqual({
      x: 0,
      y: header!.height,
      width: viewport.width,
      height: viewport.height - header!.height,
    });
  await page.getByRole("button", { name: "Области", exact: true }).click();
  await page.getByLabel("Выборка").selectOption("groups");
  await expect(page.getByText("Всего 25")).toBeVisible();
  for (const [id, key] of [
    [420, 266],
    [176, 266],
    [484, 98],
    [266, 266],
  ]) {
    await page.getByLabel("ID области").fill(String(id));
    await page.getByText("Найти", { exact: true }).click();
    await expect(
      page.getByText("Провинция " + key, { exact: true }),
    ).toBeVisible();
    const paths = frame.locator('[data-region="' + key + '"] path');
    await expect(paths.first()).not.toHaveAttribute("fill", /#/);
    await expect(paths.last()).toHaveAttribute("fill", "#bf304390");
  }
  for (const [x, y] of [
    [2806.5, 1933.5],
    [2865.5, 1910.5],
  ]) {
    await page.getByRole("button", { name: "Закрыть", exact: true }).click();
    const rect = (await frame.locator("svg").boundingBox())!;
    await page.mouse.click(rect.x + x, rect.y + y);
    await expect(
      page.getByText("Провинция 266", { exact: true }),
    ).toBeVisible();
  }
});
