import {
  geometry,
  neighbours,
  standardBoard,
  validField,
  type Field,
  type Terrain,
} from "./grid-state";
export const tools = {
  single: "Один гекс",
  wide: "Кисть · 7 гексов",
  fill: "Залить область",
  replace: "Заменить на карте",
  inspect: "Осмотреть",
  remove: "Убрать добавленный гекс",
};
function adjacent(key: string) {
  const { col, row } = geometry(key);
  return neighbours(col, row);
}
export function paintField(
  f: Field,
  key: string,
  t: Terrain,
  tool: keyof typeof tools,
): Field {
  const keys = [...standardBoard, ...(f.extra ?? [])];
  const index = new Map(keys.map((k, i) => [k, i]));
  const at = index.get(key);
  if (at === undefined || tool === "inspect") return f;
  if (tool === "remove") {
    if (standardBoard.has(key))
      throw Error("Можно убрать только добавленный гекс");
    const extra: string[] = [],
      cells = f.cells.slice(0, standardBoard.size);
    const queue = [...standardBoard],
      seen = new Set(queue);
    for (const k of queue)
      for (const n of adjacent(k)) {
        const i = index.get(n);
        if (n === key || seen.has(n) || i === undefined) continue;
        seen.add(n);
        queue.push(n);
        extra.push(n);
        cells.push(f.cells[i]);
      }
    if (seen.size !== keys.length - 1)
      throw Error("Этот гекс соединяет части поля");
    const next: Field = { name: f.name, cells, extra };
    if (f.marks) {
      next.marks = { ...f.marks };
      delete next.marks[key];
    }
    if (!validField(next)) throw Error("Проверьте название и границы поля");
    return next;
  }
  const from = f.cells[at],
    chosen = new Set([key]);
  if (tool === "wide") for (const n of adjacent(key)) chosen.add(n);
  if (tool === "fill")
    for (const k of chosen)
      for (const n of adjacent(k)) {
        const i = index.get(n);
        if (i !== undefined && f.cells[i] === from) chosen.add(n);
      }
  const cells = f.cells.map((v, i) =>
    (tool === "replace" ? v === from : chosen.has(keys[i])) ? t : v,
  );
  return cells.some((v, i) => v !== f.cells[i]) ? { ...f, cells } : f;
}
