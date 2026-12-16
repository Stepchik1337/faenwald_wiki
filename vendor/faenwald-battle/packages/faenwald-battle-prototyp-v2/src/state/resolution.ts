import {
  type BattleRuleset,
  type Troop,
  type Land,
  type modes,
  type faces,
  type Mod,
} from "./constitution";
export type Contact = {
  a: Troop;
  b: Troop;
  count: number;
  health: number;
  // Old saved battles retain the historical threshold calculation.
  linear?: boolean;
  face: keyof typeof faces;
  mode: keyof typeof modes;
  run: number;
  cover: number;
  origin: Land;
  target: Land;
};
export function strength(t: Troop, n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 100)
    throw Error("Численность от 1 до 100");
  return {
    health: (t.health * n) / 100,
    morale: (t.morale * n) / 100,
    attack: (t.attack * n) / 100,
  };
}
export function fightingStrength(t: Troop, count: number, health: number) {
  const full = strength(t, count);
  const fraction = Math.max(0, Math.min(1, health / full.health));
  return {
    count,
    effectiveCount: Math.max(0, Math.ceil(count * fraction - 1e-10)),
    attack: full.attack * fraction,
    fraction,
  };
}
export const mounted = (t: Troop) =>
  t.group === "horse" || (t.base || t.id) === "КЛуч";
export function resolve(r: BattleRuleset, c: Contact) {
  const { a, b, count, health, mode, cover, origin, target } = c,
    p = r.params;
  const face = b.group === "sword" && c.face === "rear" ? "flank" : c.face;
  const full = strength(a, count),
    base = full.attack,
    shot = mode !== "melee",
    run = a.abilities.includes("charge") && !shot ? c.run : 0;
  const charge = (run * (a.armor === "none" ? 0 : p[a.armor])) / 100;
  const trace: string[] = ["База " + base];
  const cap = base * p.cap;
  let physical = base,
    morale = (base * p.ratio) / 100;
  const scale = (name: string, x: number, stat: Mod["stat"] = "both") => {
    if (x === 1) return;
    if (stat !== "morale") physical *= x;
    if (stat !== "health") morale *= x;
    trace.push(
      name +
        " ×" +
        x +
        (stat === "health"
          ? " (здоровье)"
          : stat === "morale"
            ? " (мораль)"
            : ""),
    );
  };
  trace.push("Мораль " + (p.ratio < 0 ? "не определена" : p.ratio + "%"));
  if (!c.linear && (
    health * 100 < full.health * p.threshold ||
    (r.inclusive && health * 100 === full.health * p.threshold)
  ))
    scale("Ослабление", p.weak);
  if (a.group === "bow") {
    if (mode === "direct" && (a.base || a.id) !== "Арб")
      scale("Прямая наводка", p.direct);
    if (!shot && (a.base || a.id) !== "КЛуч" && origin !== "forest")
      scale("Ближний бой", (a.base || a.id) === "Арб" ? p.crossMelee : p.melee);
  }
  scale("Направление", p[face], "morale");
  scale("Разбег", 1 + charge);
  if (run && run >= p.run) scale("Таран", p.shock, "morale");
  const wall = face === "front" && b.abilities.includes("wall") && cover > 0;
  if (wall) scale("Сомкнутый строй", cover === 2 ? p.two : p.one);
  const delta = r.terrain[origin].height - r.terrain[target].height;
  if (delta && a.group !== "bow")
    scale(
      "Высота",
      delta === 2
        ? p.high
        : delta === 1
          ? p.hill
          : delta === -1
            ? p.valley
            : p.low,
    );
  if (shot) scale("Укрытие", r.terrain[target].ranged);
  for (const m of [...r.mods].sort((x, y) => x.priority - y.priority)) {
    if (
      !m.enabled ||
      (m.from && m.from !== a.group) ||
      (m.to && m.to !== b.group) ||
      (m.unit && m.unit !== a.id && m.unit !== a.base) ||
      (m.target && m.target !== b.id && m.target !== b.base) ||
      (m.mode && m.mode !== mode) ||
      (m.face && m.face !== face) ||
      (m.terrain && m.terrain !== target) ||
      (m.ability && !a.abilities.includes(m.ability)) ||
      (m.condition === "charge" && !run) ||
      (m.condition === "shot" && !shot)
    )
      continue;
    if (m.op === "multiply") {
      scale(m.name, m.value, m.stat);
      continue;
    }
    const adjust = (n: number, v: number) =>
      m.op === "limit"
        ? Math.min(n, m.value)
        : m.op === "override"
          ? m.value
          : n + m.value * (m.op === "coefficient" ? v : 1);
    if (m.stat !== "morale") physical = adjust(physical, base);
    if (m.stat !== "health") morale = adjust(morale, (base * p.ratio) / 100);
    trace.push(m.name + " · " + m.value);
  }
  // Scale after the constitution modifiers, so even flat bonuses and
  // overrides cannot restore damage lost to reduced fighting strength.
  const readiness = c.linear ? Math.max(0, Math.min(1, health / full.health)) : 1;
  scale("Боеспособность", readiness);
  const effectiveCap = cap * readiness;
  const raw = [physical, p.ratio < 0 ? null : morale];
  const cavalry = a.group === "horse";
  const round = (n: number) => Math.floor(Math.max(0, n) + 0.5 + 1e-10);
  const result = {
    health: round(Math.min(effectiveCap, physical)),
    morale:
      p.ratio < 0 ? null : round(cavalry ? morale : Math.min(effectiveCap, morale)),
    reflected:
      wall && charge
        ? p.reflection < 0
          ? null
          : round((base * charge * p.reflection * readiness) / 100)
        : 0,
  };
  trace.push(
    "До округления " + raw.join(" / "),
    "Предел " + effectiveCap + (cavalry ? " · мораль без предела" : ""),
    "Итог " + result.health + " / " + (result.morale ?? "—"),
  );
  return { ...result, trace, raw, cap: effectiveCap };
}
export function casualties(
  r: BattleRuleset,
  n: number,
  lostFraction: number,
  escaped: boolean,
  rank = 0,
) {
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 100 ||
    lostFraction < 0 ||
    lostFraction > 1 ||
    !Number.isFinite(lostFraction) ||
    rank === 1 ||
    rank < 0 ||
    !Number.isInteger(rank)
  )
    throw Error("Проверьте численность, потери и ранг");
  const p = r.params,
    loss = escaped ? (n * lostFraction * p.loss) / 100 : n;
  const captive = escaped ? 0 : (n * p.capture) / 100;
  const healed =
    escaped && rank >= 2
      ? (loss * Math.min(p.maxMedic, p.medic * (rank - 1))) / 100
      : 0;
  return {
    dead: loss - captive - healed,
    captive,
    escaped: n - loss,
    healed,
    total: loss - healed,
  };
}
