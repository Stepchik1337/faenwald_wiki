import { it, expect } from "vitest";
import { paintField } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/field-tools";
import {
  standard,
  type Field,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
it("Кисть и заливка не перепрыгивают на отдельный остров", () => {
  const f: Field = { name: "Берег", cells: standard.map(() => "plain") };
  const a = paintField(f, "6,7", "water", "wide");
  expect(a.cells.filter((t) => t === "water")).toHaveLength(7);
  const b = paintField(a, "0,0", "water", "single");
  const c = paintField(b, "6,7", "forest", "fill");
  expect(c.cells.filter((t) => t === "water")).toHaveLength(1);
  expect(paintField(b, "6,7", "forest", "replace").cells).not.toContain(
    "water",
  );
  expect(f.cells).not.toContain("water");
});
it("Удаление не оставляет изолированные клетки", () => {
  const f: Field = {
    name: "Край",
    cells: [...standard, "water", "forest"],
    extra: ["-1,0", "-2,0"],
  };
  expect(() => paintField(f, "-1,0", "plain", "remove")).toThrow(/соединяет/);
  expect(paintField(f, "-2,0", "plain", "remove").extra).toEqual(["-1,0"]);
});
