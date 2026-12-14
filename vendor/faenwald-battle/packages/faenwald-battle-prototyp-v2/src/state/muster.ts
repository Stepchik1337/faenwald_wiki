import { standardBoard } from "./grid-state";
import {
  defaults,
  type Edition,
  type BattleRuleset,
  type Land,
} from "./constitution";
import { initialBattle, MOVE_ALLOWANCE } from "./battle-engine";
import { configure } from "./campaign";
import { standard, validField, type Field } from "./grid-state";
import type { AvatarCode } from "./avatar-code";

export const budgets = [
  {
    gold: 150000,
    count: 4,
    name: "Стычка",
    example: "2 средних копейщика и 2 лучника",
  },
  {
    gold: 300000,
    count: 6,
    name: "Сражение",
    example: "3 тяжёлых копейщика, 2 лучника и лёгкая кавалерия",
  },
  {
    gold: 600000,
    count: 11,
    name: "Генеральная битва",
    example:
      "4 тяжёлых копейщика, 2 средние кавалерии, 4 лучника и лёгкая кавалерия",
  },
];
export type Side = "red" | "blue";
export type Placement = [type: number, cell: number, facing: number];
export type Draft = { army: Placement[]; revision: number; ready: boolean };
export type Muster = {
  gold: number;
  field: Field;
  edition: Edition | null;
  teams: Record<Side, Draft>;
};
export type Personal = Omit<Muster, "teams"> &
  Draft & { opponentReady: boolean };
export const presets: Field[] = [
  { name: "Встречное поле", cells: standard },
  {
    name: "Лесная переправа",
    cells: standard.map((_, i) => {
      const x = i % 13,
        y = Math.floor(i / 13);
      if (y === 7) return [2, 6, 10].includes(x) ? "path" : "water";
      if (x === 6) return "path";
      if ([1, 2, 10, 11].includes(x) && [4, 5, 9, 10].includes(y))
        return "forest";
      return [3, 9].includes(x) && [5, 9].includes(y) ? "hills" : "plain";
    }),
  },
];
const alphabet: Land[] = [
  "plain",
  "path",
  "arcane",
  "hills",
  "crag",
  "mud",
  "bush",
  "forest",
  "mountain",
  "water",
  "bog",
];
export function encodeField(f: Field) {
  return {
    name: f.name,
    terrain: f.cells.map((c) => alphabet.indexOf(c).toString(16)).join(""),
  };
}
function coordinate(field: Field, i: number) {
  return i < 195 ? (i % 13) + "," + Math.floor(i / 13) : field.extra![i - 195];
}
export function zones(field: Field) {
  const marks = field.marks;
  if (
    marks &&
    Object.values(marks).some((m) => m.kind === "blue" || m.kind === "red")
  )
    return (side: Side, i: number) =>
      Number.isInteger(i) &&
      i >= 0 &&
      i < field.cells.length &&
      marks[coordinate(field, i)]?.kind === side;
  return zone;
}
export function zone(side: Side, i: number) {
  return (
    Number.isInteger(i) &&
    i >= 0 &&
    i < 195 &&
    (side === "red" ? i < 39 : i >= 156)
  );
}
export function capacities(field: Field, rules: BattleRuleset) {
  const has = zones(field);
  return (["blue", "red"] as const).map(
    (side) =>
      field.cells.filter((_, i) => has(side, i) && openTile(field, rules, i))
        .length,
  );
}
export function openTile(f: Field, r: BattleRuleset, i: number) {
  const terrain = f.cells[i];
  return r.terrain[terrain === "water" && r.winter ? "plain" : terrain].pass;
}
export function newMuster(
  gold: number,
  map: ReturnType<typeof encodeField>,
  edition: Edition | null,
): Muster {
  if (
    !budgets.some((b) => b.gold === gold) ||
    typeof map?.terrain !== "string" ||
    !/^[0-9a]{195}$/.test(map.terrain)
  )
    throw Error("Проверьте масштаб и поле");
  const field = {
    name: map.name,
    cells: [...map.terrain].map((c) => alphabet[parseInt(c, 16)]),
  };
  return fieldMuster(gold, field, edition);
}
export function fieldMuster(
  gold: number,
  field: Field,
  edition: Edition | null,
): Muster {
  if (!budgets.some((b) => b.gold === gold)) throw Error("Неверный бюджет");
  const rules = edition?.rules ?? defaults;
  if (!validField(field) || capacities(field, rules).includes(0))
    throw Error("Нужны свободные клетки для обеих сторон");
  if (!rules.troops.some((t) => t.cost !== null && t.cost <= gold))
    throw Error("Нет доступных отрядов");
  const empty = (): Draft => ({ army: [], ready: false, revision: 0 });
  return { gold, field, edition, teams: { red: empty(), blue: empty() } };
}

export function price(
  m: Pick<Muster, "field" | "gold" | "edition">,
  side: Side,
  army: Placement[],
) {
  const rules = m.edition?.rules ?? defaults;
  if (!Array.isArray(army) || army.length > 39)
    throw Error("Некорректный состав");
  const has = zones(m.field);
  let spent = 0;
  const taken = new Set<number>();
  for (const p of army) {
    if (!Array.isArray(p) || p.length !== 3)
      throw Error("Проверьте расстановку");
    const [type, i, angle] = p;
    const cost = rules.troops[type]?.cost;
    if (!Number.isInteger(type) || cost == null)
      throw Error("Отряд недоступен");
    if (
      !has(side, i) ||
      taken.has(i) ||
      !openTile(m.field, rules, i) ||
      ![0, 60, 120, 180, 240, 300].includes(angle)
    )
      throw Error("Недопустимая позиция");
    taken.add(i);
    spent += cost;
  }
  if (spent > m.gold) throw Error("Недостаточно золота");
  return spent;
}

export function revise(m: Muster, side: Side, d: Draft) {
  const old = m.teams[side];
  if (old.revision !== d.revision)
    throw Error("Расстановка изменилась. Проверьте состав");
  if (
    typeof d.ready !== "boolean" ||
    (old.ready &&
      (d.ready || JSON.stringify(old.army) !== JSON.stringify(d.army)))
  )
    throw Error("Сначала снимите готовность");
  price(m, side, d.army);
  if (d.ready && !d.army.length) throw Error("Наймите хотя бы один отряд");
  m.teams[side] = { army: d.army, ready: d.ready, revision: old.revision + 1 };
}
export function musterBattle(m: Muster, battleId: string) {
  const s = initialBattle("line-clash", battleId);
  s.scenarioId = "muster";
  const rules = m.edition?.rules ?? defaults;
  const types: Record<string, string> = {};
  s.units = (["blue", "red"] as const).flatMap((side) => {
    const d = m.teams[side];
    if (!d.ready || !d.army.length) throw Error("Ожидание готовности");
    price(m, side, d.army);
    return d.army.map(([type, i, facing]) => {
      const t = rules.troops[type],
        id = side + "-" + i;
      types[id] = t.id;
      return fighter(id, side, coordinate(m.field, i), facing, t);
    });
  });
  s.order = [...s.units]
    .sort((a, b) => b.initiative - a.initiative)
    .map((u) => u.id);
  if (m.edition) configure(s, m.edition, m.field, [], types);
  return s;
}

export function compose(
  m: Pick<Muster, "field" | "gold" | "edition">,
  side: Side,
  raw: unknown,
): Placement[] {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("format" in raw) ||
    raw.format !== "fw-roster-1" ||
    !("troops" in raw) ||
    !Array.isArray(raw.troops) ||
    !raw.troops.length ||
    raw.troops.length > 39
  )
    throw Error("Неверный шаблон состава");
  const rules = m.edition?.rules ?? defaults;
  const has = zones(m.field);
  const slots = m.field.cells
    .map((_, i) => i)
    .filter((i) => has(side, i) && openTile(m.field, rules, i));
  if (slots.length < raw.troops.length)
    throw Error("Недостаточно места в зоне");
  const army: Placement[] = raw.troops.map((id, i) => [
    rules.troops.findIndex((t) => t.id === id),
    slots[i],
    side === "blue" ? 0 : 180,
  ]);
  price(m, side, army);
  return army;
}

function fighter(
  id: string,
  side: Side,
  cell: string,
  facing: number,
  t: import("./constitution").Troop,
) {
  return {
    id,
    side,
    cell,
    facing,
    code: (t.base || t.id) as AvatarCode,
    title: t.name,
    kind: t.group === "horse" ? ("sword" as const) : t.group,
    initiative: t.speed,
    left: MOVE_ALLOWANCE,
    total: MOVE_ALLOWANCE,
    stats: { health: t.health, attack: t.attack, morale: t.morale },
  };
}
export type Pinned = {
  id: string;
  version: number;
  name: string;
  fieldId: string;
  fieldVersion: number;
  units: { cell: string; side: Side; troop: string; facing: number }[];
};
export function fromCatalog(
  source: Pinned,
  field: Field,
  edition: Edition | null,
  battleId: string,
) {
  const bad = (): never => {
    throw Error("Несовместимый снимок сценария");
  };
  if (
    !source ||
    ![source.id, source.fieldId].every(
      (v) => typeof v === "string" && /^[a-f0-9-]{36}$/.test(v),
    ) ||
    ![source.version, source.fieldVersion].every(
      (v) => Number.isSafeInteger(v) && v > 0,
    ) ||
    typeof source.name !== "string" ||
    !source.name.trim() ||
    source.name.length > 64 ||
    !Array.isArray(source.units) ||
    source.units.length > 160 ||
    !validField(field) ||
    !["blue", "red"].every((side) => source.units.some((u) => u?.side === side))
  )
    return bad();
  const cells = new Map(
    [...standardBoard, ...(field.extra ?? [])].map((k, i) => [k, i]),
  );
  const rules = edition?.rules ?? defaults;
  const types: Record<string, string> = {};
  const s = initialBattle("line-clash", battleId);
  s.scenarioId = "catalog";
  s.origin = structuredClone(source);
  s.units = source.units.map(({ side, cell, facing, troop }) => {
    const i = cells.get(cell),
      t = rules.troops.find((v) => v.id === troop);
    if (
      !t ||
      t.cost === null ||
      i === undefined ||
      !openTile(field, rules, i) ||
      !["red", "blue"].includes(side) ||
      ![0, 60, 120, 180, 240, 300].includes(facing)
    )
      return bad();
    cells.delete(cell);
    const id = side + "-" + i;
    types[id] = t.id;
    return fighter(id, side, cell, facing, t);
  });
  s.order = [...s.units]
    .sort((a, b) => b.initiative - a.initiative)
    .map((u) => u.id);
  if (edition) configure(s, edition, field, [], types);
  return s;
}
