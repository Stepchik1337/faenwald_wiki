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
    const tile = frame.locator('img[src$="reference-2048-2048.png"]');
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
            "public/world-map/reference-" + x + "-" + y + ".png",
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
  await page.getByRole("button", { name: "Границы" }).click();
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
  await page.route("**/reference-overview.png", (r) => r.abort(), { times: 1 });
  await page.goto("/map");
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect
    .poll(() =>
      page
        .getByRole("img", { name: "Мир Фенвальда с границами" })
        .evaluate((i) => (i as HTMLImageElement).naturalWidth),
    )
    .toBe(1096);
});
