import { bearing, distance, type Computer, type Settings } from "./ai";
import { defaults, type Edition } from "./constitution";
import {
  fieldMuster,
  musterBattle,
  price,
  compose,
  revise,
  openTile,
  zones,
  type Side,
  type Muster,
  type Placement,
} from "./muster";
import { standardBoard, neighbours, geometry, type Field } from "./grid-state";

export type PublicSetup = Pick<Muster, "field" | "gold" | "edition">;
export function recruit(
  { field, gold, edition }: PublicSetup,
  side: Side,
  c: Settings,
) {
  const setup = { field, gold, edition },
    rules = edition?.rules ?? defaults;
  const keys = [...standardBoard, ...(field.extra ?? [])];
  const has = zones(field);
  const usable = keys.map((_, i) => i).filter((i) => openTile(field, rules, i));
  const enemy = usable.filter((i) => has(side === "blue" ? "red" : "blue", i));
  const slots = usable.filter((i) => has(side, i));
  if (!enemy.length || !slots.length) throw Error("Нет места в зоне");
  const open = new Set(usable.map((i) => keys[i]));
  const space = (i: number) => {
    const { col, row } = geometry(keys[i]);
    return neighbours(col, row).filter((k) => open.has(k)).length;
  };
  const room = slots.reduce((n, i) => n + space(i), 0) / slots.length;
  const types: number[] = [];
  let left = gold;
  while (types.length < Math.min(39, slots.length)) {
    const priority = (i: number) => {
      const t = rules.troops[i],
        same = types.filter((j) => rules.troops[j].group === t.group).length;
      const favored =
        (c.style === 3 && t.group === "horse") ||
        (c.style === 2 && t.group === "spear") ||
        (c.style === 1 && t.group === "sword") ||
        (c.style === 4 && t.group === "bow");
      const ability =
        t.attack +
        t.health * 0.35 +
        t.morale * 0.15 +
        t.speed * (t.group === "horse" ? room : 3);
      return (
        (ability * (favored ? 1.5 : 1)) /
        ((1 + same * 0.55) * Math.sqrt(1 + t.cost! / 40000))
      );
    };
    const next = rules.troops
      .map((_, i) => i)
      .filter(
        (i) => rules.troops[i].cost !== null && rules.troops[i].cost! <= left,
      )
      .sort((a, b) => priority(b) - priority(a))[0];
    if (next === undefined) break;
    types.push(next);
    left -= rules.troops[next].cost!;
  }
  const army = compose(setup, side, {
    format: "fw-roster-1",
    troops: types.map((i) => rules.troops[i].id),
  });
  const separation = new Map(
    slots.map((i) => [
      i,
      enemy.reduce((n, j) => n + distance(keys[i], keys[j]), 0) / enemy.length,
    ]),
  );
  const placed: number[] = [];
  for (const p of army) {
    const group = rules.troops[p[0]].group;
    const rank = (i: number) => {
      const d = separation.get(i)!;
      return (
        (group === "bow" ? d : -d) +
        space(i) * (group === "horse" ? 2 : 0.15) +
        placed.filter((j) => distance(keys[i], keys[j]) < 1.5).length * 0.6
      );
    };
    const values = new Map(slots.map((i) => [i, rank(i)]));
    slots.sort((a, b) => values.get(b)! - values.get(a)!);
    const i = slots.shift()!;
    placed.push(i);
    p[1] = i;
    const nearest = enemy
      .slice()
      .sort(
        (a, b) => distance(keys[i], keys[a]) - distance(keys[i], keys[b]),
      )[0];
    p[2] = (Math.round(bearing(keys[i], keys[nearest]) / 60) * 60) % 360;
  }
  price(setup, side, army);
  return army;
}
export function localArmy(
  roster: NonNullable<Computer["roster"]>,
  field: Field,
  edition: Edition | null,
  id: string,
) {
  const m = fieldMuster(roster.gold, field, edition);
  for (const side of ["blue", "red"] as const)
    revise(m, side, {
      ready: true,
      revision: 0,
      army: roster[side] as Placement[],
    });
  return musterBattle(m, id);
}
