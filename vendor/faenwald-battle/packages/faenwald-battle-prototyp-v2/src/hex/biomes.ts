import {
  hexRegionOutline,
  sharedEdge,
  HEX_SIZE,
  type Point,
  type HexCell,
} from "./hex-layout";
import { neighbours, type Terrain } from "../state/grid-state";

// Draw higher relief over grass. Roads are a separate pass above all ground.
export const depth: Record<Terrain, number> = {
  plain: 0,
  path: 0,
  mud: 1,
  bog: 2,
  bush: 3,
  hills: 4,
  crag: 5,
  mountain: 6,
  arcane: 7,
  forest: 8,
  water: 9,
};

function hash(x: number, y: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const round = (v: number) => Math.round(v * 100) / 100;
const pos = (p: Point) => round(p.x) + " " + round(p.y);
const mid = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

// Follow the water union, including islands. Open map boundaries have neither
// a beach nor an inset. Draw the same quadratic segments in the clip and rim.
export function shoreline(cells: HexCell[], read: (key: string) => Terrain) {
  const wet = cells.filter((c) => read(c.key) === "water");
  const bank = new Set<string>();
  const board = new Set(cells.map((c) => c.key));
  for (const c of wet) {
    neighbours(c.col, c.row).forEach((key, i) => {
      if (board.has(key) && read(key) !== "water") {
        const [a, b] = sharedEdge(c.col, c.row, 30 + i * 60)!;
        bank.add(pos(mid(a, b)));
      }
    });
  }
  let rim = "";
  const loops = hexRegionOutline(wet, (points) => {
    const samples = points.map((a, i) => {
      const b = points[(i + 1) % points.length],
        m = mid(a, b);
      const coast = bank.has(pos(m));
      const d = coast
        ? (hash(Math.round(m.x), Math.round(m.y)) - 0.5) * 0.19
        : 0;
      return { x: m.x + (b.y - a.y) * d, y: m.y - (b.x - a.x) * d, coast };
    });
    // A three-point filter damps the alternating offset of a straight river.
    const p = samples.map((b, i) => {
      const a = samples[(i + samples.length - 1) % samples.length],
        c = samples[(i + 1) % samples.length];
      if (!a.coast || !b.coast || !c.coast) return b;
      return { ...mid(b, mid(a, c)), coast: true };
    });
    let fill = "";
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length],
        b = p[i],
        corner = points[i];
      if (!i) fill = "M" + pos(a);
      if (a.coast && b.coast) {
        const control = mid(mid(a, b), mid(corner, mid(a, b)));
        const curve = "Q" + pos(control) + " " + pos(b);
        fill += curve;
        rim += "M" + pos(a) + curve;
      } else {
        fill += "L" + pos(corner) + "L" + pos(b);
        if (a.coast) rim += "M" + pos(a) + "L" + pos(corner);
        if (b.coast) rim += "M" + pos(corner) + "L" + pos(b);
      }
    }
    return fill + "Z";
  });
  return { water: loops.join(""), rim, edges: bank.size };
}

export const half = HEX_SIZE * 1.35;
const smooth = (n: number) => {
  const a = Math.min(1, Math.max(0, n));
  return a * a * (3 - 2 * a);
};
// One soft stamp per source texture, never per tile or zoom level. The forest
// alpha follows highlights on the crowns so individual trees reach into grass.
export async function feather(image: HTMLImageElement, id: string) {
  const size = 320,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas");
  ctx.drawImage(image, 0, 0, size, size);
  const pixels = ctx.getImageData(0, 0, size, size),
    data = pixels.data;
  const forest = id.startsWith("forest");
  const seed = Number(id.slice(-2)) * 19;
  const apothem = (HEX_SIZE * Math.sqrt(3)) / 2;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5 - size / 2) * 2 * half) / size,
        y = ((j + 0.5 - size / 2) * 2 * half) / size;
      const distance =
        Math.max(
          Math.abs(x),
          Math.abs(x) / 2 + (Math.abs(y) * Math.sqrt(3)) / 2,
        ) - apothem;
      const k = (j * size + i) * 4;
      if (distance < -12) continue;
      if (distance > 14) {
        data[k + 3] = 0;
        continue;
      }
      const ripple =
        Math.sin(x * 0.31 + seed) * Math.cos(y * 0.24) +
        0.56 * Math.sin(0.63 * y + 0.48 * x + seed) +
        0.28 * Math.sin(1.7 * x - 0.9 * y);
      const light = (data[k] + 2 * data[k + 1] + data[k + 2]) / 4;
      const alpha = forest
        ? smooth(
            (5 + 4 * ripple + Math.min(7, (light - 65) * 0.11) - distance) / 9,
          )
        : smooth((13 + 1.6 * ripple - distance) / 13);
      data[k + 3] = Math.round(255 * alpha);
    }
  ctx.putImageData(pixels, 0, 0);
  const url = await new Promise<string>((ok, fail) =>
    canvas.toBlob((blob) => (blob ? ok(URL.createObjectURL(blob)) : fail())),
  );
  const stamp = new Image();
  stamp.src = url;
  await stamp.decode();
  return url;
}

// One shared texture fills the entire fringe. Crowns are positioned on
// exposed edges only, with bounded offsets to keep nearby roads legible.
export function forestEdge(cells: HexCell[], read: (key: string) => Terrain) {
  const board = new Set(cells.map((c) => c.key));
  let path = "";
  for (const c of cells) {
    if (read(c.key) !== "forest") continue;
    neighbours(c.col, c.row).forEach((key, i) => {
      if (
        !board.has(key) ||
        !["plain", "bush", "mud", "bog", "hills", "crag"].includes(read(key))
      )
        return;
      const [a, b] = sharedEdge(c.col, c.row, 30 + i * 60)!;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      for (let j = 0; j < 4; j++) {
        const seed = 12 * i + 3 * j;
        const rand = (n: number) => hash(c.col * 128 + seed + n, c.row);
        const t = (j + rand(0)) / 4;
        const offset = rand(1) ** 2 * 0.38;
        const x = a.x + dx * t + dy * offset,
          y = a.y + dy * t - dx * offset;
        const r = round(2 + rand(2) * 5);
        // A scalloped crown, with a different rotation for each tree.
        const theta = rand(1) * Math.PI;
        const local = (i: number, scale: number) =>
          pos({
            x: x + r * scale * Math.cos(theta + (i * Math.PI) / 6),
            y: y + r * scale * Math.sin(theta + (i * Math.PI) / 6),
          });
        path += "M" + local(0, 0.76);
        for (let lobe = 1; lobe < 12; lobe += 2)
          path += "Q" + local(lobe, 1.3) + " " + local(lobe + 1, 0.76);
        path += "Z";
      }
    });
  }
  return path;
}
