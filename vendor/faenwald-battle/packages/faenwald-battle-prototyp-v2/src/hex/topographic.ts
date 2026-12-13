import { neighbours, type Terrain } from "../state/grid-state";

export const root = "/battle-terrain/v1/";
export const groups = {
  plain: ["plain", 6],
  path: ["plain", 6],
  arcane: ["settlement", 1],
  hills: ["foothill", 4],
  crag: ["hill", 4],
  mud: ["mud", 3],
  bush: ["scrub", 4],
  forest: ["forest", 5],
  mountain: ["mountain", 4],
  water: ["water", 3],
  bog: ["swamp", 4],
} as const satisfies Record<Terrain, readonly [string, number]>;

export const suffix = (n: number) => String(n).padStart(2, "0");

// The persistent offset key survives renames, imports and server snapshots.
export function texture(t: Terrain, key: string) {
  const [group, count] = groups[t];
  let h = 2166136261;
  for (let i = 0; i < key.length; i++)
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  // Mix the low bits so runs of adjacent columns do not form stripes.
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return group + "_" + suffix(1 + (((h ^ (h >>> 16)) >>> 0) % count));
}
export function roadMask(
  col: number,
  row: number,
  read: (key: string) => Terrain,
) {
  return neighbours(col, row).reduce(
    (bits, key, i) => (read(key) === "path" ? bits | (1 << i) : bits),
    0,
  );
}
