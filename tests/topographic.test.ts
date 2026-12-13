import { it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  groups,
  texture,
  roadMask,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/hex/topographic";
import {
  neighbours,
  terrainNames,
  type Terrain,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
const base = "public/battle-terrain/v1/";
const manifest = JSON.parse(readFileSync(base + "manifest.json", "utf8"));
it("HT-01 · все группы соответствуют манифесту", () => {
  expect(Object.keys(groups).sort()).toEqual(Object.keys(terrainNames).sort());
  for (const t of Object.keys(groups) as Terrain[]) {
    const [group, count] = groups[t];
    expect(manifest.variants[group]).toHaveLength(count);
    const ids = new Set(
      Array.from({ length: 195 }, (_, i) =>
        texture(t, (i % 13) + "," + Math.floor(i / 13)),
      ),
    );
    expect([...ids].sort()).toEqual(manifest.variants[group]);
  }
  expect(texture("path", "1,-2")).toBe(texture("plain", "1,-2"));
  for (const id of Object.keys(manifest.assets))
    expect(existsSync(base + "textures/" + id + ".webp")).toBe(true);
});
it("HT-01 · 64 маски и симметрия на чётных, нечётных и добавленных рядах", () => {
  expect(manifest.roads.bitOrder).toEqual(["NE", "E", "SE", "SW", "W", "NW"]);
  expect(neighbours(1, 2)).toEqual(["1,1", "2,2", "1,3", "0,3", "0,2", "0,1"]);
  for (let mask = 0; mask < 64; mask++) {
    expect(
      existsSync(base + "roads/mask_" + String(mask).padStart(2, "0") + ".svg"),
    ).toBe(true);
    for (const row of [-3, -2, 0, 1, 2]) {
      const n = neighbours(-1, row);
      expect(
        roadMask(-1, row, (key) =>
          mask & (1 << n.indexOf(key)) ? "path" : "arcane",
        ),
      ).toBe(mask);
      n.forEach((key, i) => {
        const [x, y] = key.split(",").map(Number);
        expect(neighbours(x, y)[(i + 3) % 6]).toBe("-1," + row);
      });
    }
  }
});
