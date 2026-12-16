import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  counterURL,
  detail,
  fraction,
  rankLabel,
  turnDelta,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/units/heraldry";

it("resolves all insignia with matching transparent WebP sets", () => {
  const codes =
    "ЛКо СКо ТКо ЛПо СПо ТПо ЛКа СКа ТКа Луч КЛуч Лонг Арб Инж Мед unknown".split(
      " ",
    );
  const expected =
    "spearman_light spearman_medium spearman_heavy infantry_light infantry_medium infantry_heavy cavalry_light cavalry_medium cavalry_heavy archer horse_archer longbowman crossbowman engineers medics custom_unit".split(
      " ",
    );
  for (const side of ["red", "blue", "neutral"])
    codes.forEach((code, i) => {
      const url = counterURL(code, side);
      expect(url).toBe(
        "/battle-counters/tokens/" + side + "/" + expected[i] + ".webp",
      );
      expect(readFileSync("public" + url).toString("ascii", 8, 12)).toBe(
        "WEBP",
      );
    });
  expect(counterURL("custom", "red", "ЛПо")).toBe(counterURL("ЛПо", "red"));
  expect(counterURL("constructor", "../")).toBe(counterURL(""));
});
it("handles wraparound, optional rank, camera thresholds and real denominators", () => {
  expect(turnDelta(300, 0)).toBe(60);
  expect(turnDelta(0, 300)).toBe(-60);
  expect([40, 56, 80, 120].map(detail)).toEqual([
    "far",
    "normal",
    "normal",
    "near",
  ]);
  expect([undefined, 0, 1, 4, 6, 7].map(rankLabel)).toEqual([
    "",
    "",
    "I",
    "IV",
    "VI",
    "",
  ]);
  expect(fraction(35, 70)).toBe(0.5);
  expect(fraction(85, 75)).toBe(1);
  expect(fraction(0, 0)).toBe(0);
});
