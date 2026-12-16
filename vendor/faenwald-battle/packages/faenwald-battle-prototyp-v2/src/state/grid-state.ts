import { land, type Land } from "./constitution";
import { computed, signal } from "@preact/signals-react";
import {
  buildGrid,
  cellKey,
  hexCenter,
  HEX_SIZE,
  neighborCell,
  type HexCell,
} from "../hex/hex-layout";

type Terrain = Land;

const COLS = 13;
const ROWS = 15;

const base = buildGrid(COLS, ROWS);

// Hand-placed blobs. The example grid is static, so the terrain map is built
// once instead of living in a signal.
const PATH: Array<[number, number]> = [
  [6, 0],
  [5, 1],
  [6, 2],
  [5, 3],
  [6, 4],
  [5, 5],
  [6, 6],
  [5, 7],
  [6, 8],
  [5, 9],
  [6, 10],
  [5, 11],
  [6, 12],
  [5, 13],
  [6, 14],
];

const ARCANE: Array<[number, number]> = [
  [3, 0],
  [4, 0],
  [2, 1],
  [3, 1],
  [4, 1],
  [3, 2],
  [4, 2],
  [3, 3],
  [4, 3],
  [7, 3],
  [8, 3],
  [7, 4],
  [8, 4],
  [4, 10],
  [3, 11],
  [4, 11],
  [7, 11],
  [8, 11],
  [4, 12],
  [7, 12],
];

const HILLS: Array<[number, number]> = [
  [1, 4],
  [2, 4],
  [3, 4],
  [0, 5],
  [1, 5],
  [2, 5],
  [3, 5],
  [0, 6],
  [1, 6],
  [2, 6],
  [3, 6],
  [0, 7],
  [1, 7],
  [2, 7],
  [1, 8],
  [2, 8],
  [10, 5],
  [11, 5],
  [9, 6],
  [10, 6],
  [11, 6],
  [9, 7],
  [10, 7],
  [11, 7],
  [9, 8],
  [10, 8],
];

const CRAG: Array<[number, number]> = [
  [1, 5],
  [2, 5],
  [1, 6],
  [2, 6],
  [1, 7],
  [10, 6],
  [10, 7],
];

const terrainByKey = buildTerrainMap();
export const terrainNames = land;
export const standard = base.cells.map(
  (cell) => terrainByKey.get(cell.key) ?? "plain",
);
export type Mark = {
  kind: "red" | "blue" | "exit" | "wagon" | "label";
  text: string;
};
export type Field = {
  marks?: Record<string, Mark>;
  name: string;
  cells: Terrain[];
  extra?: string[];
};
export const field = signal<Field>({ name: "Моё поле", cells: standard });
export const stagingMap=signal<Field|undefined>(undefined);
const renderedField=computed(()=>stagingMap.value??field.value);
export const palette = computed(() => renderedField.value.cells);
export const MAX_EXTRA = 1000;
const original = new Set(base.cells.map((c) => c.key));
export function neighbours(col: number, row: number) {
  return [30, 90, 150, 210, 270, 330].map((dir) => {
    const pos = neighborCell(col, row, dir)!;
    return cellKey(pos.col, pos.row);
  });
}
export function geometry(key: string): HexCell {
  const [col, row] = key.split(",").map(Number);
  return { key, col, row, ...hexCenter(col, row, HEX_SIZE) };
}
export function validField(f: Field) {
  if (
    !f ||
    Object.keys(f).some(
      (k) => !["name", "cells", "extra", "marks"].includes(k),
    ) ||
    typeof f.name !== "string" ||
    !f.name.trim() ||
    f.name.length > 40 ||
    (f.extra !== undefined && !Array.isArray(f.extra))
  )
    return false;
  const added = f.extra ?? [];
  if (
    added.length > MAX_EXTRA ||
    !Array.isArray(f.cells) ||
    f.cells.length !== standard.length + added.length ||
    !f.cells.every(
      (t) => typeof t === "string" && Object.hasOwn(terrainNames, t),
    )
  )
    return false;
  const seen = new Set(original);
  for (const key of added) {
    if (typeof key !== "string" || key.length > 12 || seen.has(key))
      return false;
    const { col, row } = geometry(key);
    if (
      !Number.isInteger(col) ||
      !Number.isInteger(row) ||
      cellKey(col, row) !== key ||
      !neighbours(col, row).some((k) => seen.has(k))
    )
      return false;
    seen.add(key);
  }
  if (f.marks !== undefined) {
    if (!f.marks || typeof f.marks !== "object" || Array.isArray(f.marks))
      return false;
    for (const [k, m] of Object.entries(f.marks)) {
      if (
        !seen.has(k) ||
        !m ||
        typeof m !== "object" ||
        Object.keys(m).length !== 2 ||
        !["red", "blue", "exit", "wagon", "label"].includes(m.kind) ||
        typeof m.text !== "string" ||
        m.text.length > 32
      )
        return false;
    }
  }
  return true;
}
export function frontier(cells: HexCell[]) {
  const keys = new Set(cells.map((c) => c.key)),
    edge = new Set<string>();
  for (const c of cells)
    for (const k of neighbours(c.col, c.row)) if (!keys.has(k)) edge.add(k);
  return [...edge].map(geometry);
}
export function boundsOf(cells: HexCell[]) {
  const xs = cells.map((c) => c.x),
    ys = cells.map((c) => c.y);
  const x = Math.min(...xs) - HEX_SIZE,
    y = Math.min(...ys) - HEX_SIZE;
  return {
    x,
    y,
    width: Math.max(...xs) + HEX_SIZE - x,
    height: Math.max(...ys) + HEX_SIZE - y,
  };
}
const extras = computed(() => renderedField.value.extra);
const layout = computed(() => {
  const cells = extras.value?.length
    ? [...base.cells, ...extras.value.map(geometry)]
    : base.cells;
  return {
    cells,
    bounds: cells === base.cells ? base.bounds : boundsOf(cells),
    index: new Map(cells.map((c, i) => [c.key, i])),
  };
});
export const board = computed(() => new Set(layout.value.index.keys()));
export const standardBoard: ReadonlySet<string> = original;
const grid = {
  get cells() {
    return layout.value.cells;
  },
  get bounds() {
    return layout.value.bounds;
  },
};

const selectedKey = signal<string | null>(null);

const selectedCell = computed<HexCell | null>(() => {
  const key = selectedKey.value;
  if (key === null) {
    return null;
  }
  return cellOf(key);
});

const hoveredKey = signal<string | null>(null);

const hoveredCell = computed<HexCell | null>(() => {
  const key = hoveredKey.value;
  if (key === null) {
    return null;
  }
  return cellOf(key);
});

function buildTerrainMap(): Map<string, Terrain> {
  const map = new Map<string, Terrain>();
  const layers: Array<[Terrain, Array<[number, number]>]> = [
    ["hills", HILLS],
    ["crag", CRAG],
    ["arcane", ARCANE],
    ["path", PATH],
  ];

  for (const [terrain, coords] of layers) {
    for (const [col, row] of coords) {
      map.set(cellKey(col, row), terrain);
    }
  }

  return map;
}

function cellOf(key: string): HexCell | null {
  return grid.cells[layout.value.index.get(key) ?? -1] ?? null;
}

function terrainOf(key: string): Terrain {
  return palette.value[layout.value.index.get(key) ?? -1] ?? "plain";
}

function selectCell(key: string): void {
  selectedKey.value = selectedKey.value === key ? null : key;
}

// Selects without the toggle above. A control outside the canvas — a roster row
// pointing at a placed unit, say — uses this: clicking it twice should leave the
// unit selected rather than blink the selection off.
function focusCell(key: string): void {
  selectedKey.value = key;
}

function clearSelection(): void {
  selectedKey.value = null;
}

function hoverCell(key: string | null): void {
  hoveredKey.value = key;
}

export {
  COLS,
  ROWS,
  cellOf,
  clearSelection,
  focusCell,
  grid,
  hoverCell,
  hoveredCell,
  hoveredKey,
  selectCell,
  selectedCell,
  selectedKey,
  terrainOf,
};
export type { Terrain };
