import { test, expect } from "@playwright/test";
import {
  initialBattle,
  actor,
} from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import { configure } from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign";
import { defaults } from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
import { encodeBattle } from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-save";
test("Жетон и корона при спешивании и седлании", async ({ page }, info) => {
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  rules.inclusive = true;
  rules.lineup.ЛПо = "ЛКа";
  const state = initialBattle("line-clash", "visual");
  const e = { rules, id: 7, hash: "test" };
  const id = actor(configure(structuredClone(state), e));
  const battle = configure(state, e, undefined, [id]);
  await page.addInitScript(
    (json) => localStorage.setItem("faenwald.training.v1", json),
    encodeBattle(battle, []),
  );
  await page.goto("/battle?mode=training");
  const g = page.frameLocator("iframe");
  await g.getByText("Восстановить", { exact: true }).click();
  const counter = g.locator("[data-active][data-counter]");
  await expect(counter).toHaveAttribute("data-counter", "ЛКа");
  await expect(counter.locator("[data-ruler]")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("mounted.png") });
  const log = g.getByRole("button", { name: /Устав № 7/ });
  await log.click();
  await g.getByRole("button", { name: /Спешиться/ }).click();
  await expect(counter).toHaveAttribute("data-counter", "ЛКо");
  await expect(g.locator("[data-horses]")).toHaveCount(1);
  await expect(counter.locator("[data-ruler]")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("dismount.png") });
  await log.click();
  await g.getByRole("button", { name: "Оседлать" }).click();
  await expect(counter).toHaveAttribute("data-counter", "ЛКа");
  await expect(g.locator("[data-horses]")).toHaveCount(0);
});
test("Отсутствующее изображение заменяется резервным жетоном своей стороны", async ({
  page,
}) => {
  await page.route("**/tokens/blue/spearman_light.webp", (r) => r.abort());
  await page.goto("/battle");
  const g = page.frameLocator("iframe");
  await g.getByText("Сражение", { exact: true }).click();
  await expect(
    g.locator('[data-counter="ЛКо"][data-side=blue] image').first(),
  ).toHaveAttribute("href", /blue\/custom_unit.webp$/);
});
