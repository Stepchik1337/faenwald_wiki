import { expect, test } from "@playwright/test";

test("public forms, calculator, atlas and navigation fit supported viewports", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "chromium",
    "Explicit viewports verified in Chromium",
  );
  for (const [route, name] of [
    ["/login", "login"],
    ["/register", "register"],
    ["/states/calculator", "calculator"],
    ["/states/analytics", "analytics"],
    ["/states", "catalog"],
  ]) {
    await page.goto(route);
    await expect(page.locator("main h1").first()).toBeVisible();
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({
      path: info.outputPath(`stability-${name}-360.png`),
      animations: "disabled",
      fullPage: true,
    });
  }
});
