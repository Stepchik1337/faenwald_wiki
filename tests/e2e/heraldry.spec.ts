import { test, expect } from "@playwright/test";

test("BTL-VISUAL-01 · потеря ресурса, масштаб и клики сквозь жетоны", async ({
  page,
  isMobile,
}, info) => {
  await page.route(
    "**/battle-counters/tokens/red/spearman_light.webp",
    (route) => route.fulfill({ status: 404 }),
  );
  await page.goto("/battle");
  const game = page.frameLocator("iframe");
  await game.getByText("Сражение", { exact: true }).click();
  const token = game.locator('[data-counter="ЛКо"][data-side="red"]').first();
  await expect(token.locator("image").first()).toHaveAttribute(
    "href",
    /red\/custom_unit.webp/,
  );
  await expect(token).toHaveCSS("pointer-events", "none");
  await expect(token).toHaveAttribute("data-facing", "180");
  await expect(game.locator("[data-piece]")).toHaveCount(7);
  for (const [name, level] of [
    ["Отдалить", "far"],
    ["Приблизить", "near"],
  ]) {
    const button = game.getByRole("button", { name, exact: true });
    if (isMobile) {
      for (let i = 0; i < 12; i++) await button.click();
    } else {
      await game.locator("svg:has(> [data-hex-detail])").hover();
      await page.mouse.wheel(0, level === "far" ? 2000 : -3000);
    }
    await expect(game.locator("[data-hex-detail]")).toHaveAttribute(
      "data-hex-detail",
      level,
    );
    await page.screenshot({ path: info.outputPath(level + ".png") });
  }
});
