import { approach, coordination, type Plan } from "./ai-plan";
import {
  actor,
  MOVE_ALLOWANCE,
  applyCommand,
  destinations,
  targetsForUnit,
  type Action,
  type BattleState,
  type BattleCommand,
} from "./battle-engine";
import { targets, breakthroughs } from "./campaign";
import { geometry, standardBoard } from "./grid-state";
import { bearingBetween, HEX_SIZE } from "../hex/hex-layout";
import type { Side, Placement } from "./muster";

export const levels = ["Новобранец", "Ветеран", "Полководец"] as const;
export const styles = [
  "Сбалансированный",
  "Агрессивный",
  "Оборонительный",
  "Манёвренный",
  "Осторожный",
] as const;
export type Settings = {
  level: number;
  style: number;
  seed: number;
  version?: 1 | 2;
};
export type Computer = Settings & {
  version: 1 | 2;
  side: Side;
  mode: "training" | "muster";
  roster?: { gold: number; blue: Placement[]; red: Placement[] };
};
export type Weights = {
  advance: number;
  safety: number;
  damage: number;
  morale: number;
  position: number;
  support: number;
  depth: number;
  width: number;
};
export function weights(c: Settings): Weights {
  const [advance, safety, damage, morale, position, support] = [
    [1, 1, 1, 1, 1, 1],
    [1.6, 0.6, 1.3, 1, 1, 0.7],
    [0.7, 1.4, 1, 1, 1.2, 1.6],
    [1.2, 0.9, 1, 1, 1.7, 0.6],
    [0.6, 1.8, 1, 1.2, 1, 1.3],
  ][c.style];
  return {
    advance,
    safety,
    damage,
    morale,
    position,
    support,
    depth: c.level + 1,
    width: [1, 2, 4][c.level],
  };
}
type Unit = BattleState["units"][number];
export function current(s: BattleState) {
  return s.units.find((u) => u.id === actor(s));
}
function options(s: BattleState, side: Side, cells = standardBoard): Action[] {
  const u = current(s);
  if (!u || u.side !== side || s.system?.result) return [];
  if (s.opportunities.length)
    return [{ type: "opportunity" }, { type: "pass" }];
  const a: Action[] = [{ type: "endTurn" }];
  if (!s.system && !u.left) return a;
  for (const t of targetsForUnit(s, u.id))
    a.push({ type: "attack", targetId: t.unitId });
  if (s.system) {
    for (const t of targets({ ...s, system: s.system }, u.id, true))
      a.push({ type: "volley", targetId: t.unitId });
    for (const path of breakthroughs(s))
      a.push({ type: "breakthrough", key: path[path.length - 2].key });
    a.push({ type: "dismount" }, { type: "remount" });
  }
  for (const m of destinations(s, u.id, cells))
    a.push({ type: "move", key: m.key });
  for (let facing = 0; facing < 360; facing += 60)
    if (facing !== u.facing) a.push({ type: "rotate", facing });
  if (s.system || u.total === MOVE_ALLOWANCE) a.push({ type: "accelerate" });
  return a;
}
export function distance(a: string, b: string) {
  const x = geometry(a),
    y = geometry(b);
  return Math.hypot(x.x - y.x, x.y - y.y) / (HEX_SIZE * Math.sqrt(3));
}
export function bearing(a: string, b: string) {
  const x = geometry(a),
    y = geometry(b);
  return bearingBetween(x.col, x.row, y.col, y.row);
}
function angle(u: Unit, v: Unit) {
  return (
    Math.abs(((bearing(u.cell, v.cell) - u.facing + 540) % 360) - 180) / 180
  );
}
function living(s: BattleState, u: Unit) {
  return (
    u.stats.health > 0 &&
    (!s.system || s.system.flags[u.id].status === "active")
  );
}
function role(s: BattleState, u: Unit) {
  const t = s.system?.edition.rules.troops.find(
    (t) => t.id === s.system?.flags[u.id].type,
  );
  return t?.group ?? u.kind;
}
// Shared pressure on weakened enemies, adjusted by local reach and troop role.
function position(s: BattleState, u: Unit, w: Weights) {
  const allies = s.units.filter(
    (v) => v.side === u.side && v !== u && living(s, v),
  );
  const enemies = s.units.filter((v) => v.side !== u.side && living(s, v));
  const kind = role(s, u);
  let best = -Infinity,
    exposure = 0;
  for (const v of enemies) {
    const d = distance(u.cell, v.cell),
      flank = angle(v, u),
      close = d < 1.8;
    const pressure = allies.filter(
      (x) => distance(x.cell, v.cell) < 2.2,
    ).length;
    const target =
      pressure * 2 -
      v.stats.health * 0.02 +
      (kind === "spear" && role(s, v) === "horse" ? 4 : 0);
    const gap = kind === "bow" ? Math.abs(d - 2.7) : d;
    best = Math.max(
      best,
      target -
        gap * 8 * w.advance +
        (flank * (kind === "horse" ? 9 : 3) - angle(u, v) * 8) * w.position,
    );
    if (close) exposure += angle(u, v) * 4 + (kind === "bow" ? 6 : 0);
  }
  const line = allies
    .filter((v) => distance(v.cell, u.cell) < 1.8)
    .reduce((n, v) => n + (role(s, v) === "bow" ? 2 : 1), 0);
  return (
    (Number.isFinite(best) ? best : 0) +
    Math.min(3, line) * w.support -
    exposure * w.safety
  );
}
function score(
  s: BattleState,
  n: BattleState,
  u: Unit,
  a: Action,
  w: Weights,
  p?: Plan,
) {
  const next = n.units.find((x) => x.id === u.id)!;
  let damage = 0,
    morale = 0,
    loss = 0;
  s.units.forEach((v, i) => {
    const b = n.units[i],
      sign = v.side === u.side ? -w.safety : 1;
    if (!p || v.code === b.code)
      damage += sign * (v.stats.health - b.stats.health);
    morale += sign * (v.stats.morale - b.stats.morale);
    if (living(s, v) && !living(n, b)) loss += sign * 60;
  });
  const risk = n.opportunities[0]?.victimId === u.id ? 12 : 0;
  const old = s.system?.flags[u.id],
    now = n.system?.flags[u.id];
  const progress = now && old && now.progress > old.progress ? 2 : 0;
  const ammo = old && now && now.arrows < old.arrows ? 1 : 0;
  const pos = position(n, next, w) - position(s, u, w);
  const route =
    p && (a.type === "move" || a.type === "rotate")
      ? coordination(p, n, next, w) - coordination(p, s, u, w)
      : 0;
  const resource =
    progress -
    ammo +
    (a.type === "accelerate" ? Math.min(4, next.left - next.total / 2) : 0) -
    Math.max(0, u.left - next.left) * 0.35;
  const total =
    damage * w.damage +
    morale * w.morale * 0.35 +
    loss +
    pos +
    route +
    resource -
    risk * w.safety +
    (a.type === "breakthrough" ? 4 : 0);
  return { total, damage, morale, pos, route, risk, resource, loss };
}
type Branch = {
  state: BattleState;
  first: BattleCommand;
  score: number;
  visited: string[];
};
function signature(s: BattleState, id: string) {
  const u = s.units.find((v) => v.id === id)!;
  return [u.cell, u.facing, u.code, s.system?.flags[id].type].join("/");
}
export function decide(
  input: BattleState,
  side: Side,
  c: Settings,
  cells = standardBoard,
  w = weights(c),
) {
  const u = current(input);
  if (!u || u.side !== side || input.system?.result) return null;
  const s = structuredClone(input);
  // Never consult the engine's next roll during lookahead.
  if (s.system)
    s.system.seed = (c.seed ^ Math.imul(s.revision + 1, 2654435761)) >>> 0;
  const seen = new Set<string>();
  const plan =
    c.version === 1 || c.level === 0 || s.opportunities.length
      ? undefined
      : approach(s, u, cells);
  const variants: {
    command: BattleCommand;
    value: ReturnType<typeof score>;
    plan: number;
  }[] = [];
  let beam: Branch[] = [],
    count = 0;
  const limit = Math.min(240, 32 * (1 + (w.depth - 1) * w.width));
  for (let i = 0; i < w.depth; i++) {
    const pool: Branch[] = [];
    for (const branch of i ? beam : [undefined]) {
      const b = branch?.state ?? s,
        visited = branch?.visited ?? [signature(b, u.id)];
      for (const action of options(b, side, cells)) {
        if (count >= limit) break;
        count++;
        const command = {
          action,
          actorId: u.id,
          battleId: b.battleId,
          revision: b.revision,
        };
        const n = applyCommand(b, command, cells);
        if (n === b) continue;
        const key = signature(n, u.id);
        if (
          branch &&
          (action.type === "move" || action.type === "rotate") &&
          visited.includes(key)
        )
          continue;
        const value = score(b, n, current(b)!, action, w, plan);
        const total = (branch?.score ?? 0) + value.total * Math.pow(0.84, i);
        const first = branch?.first ?? command;
        if (!branch) variants.push({ command, value, plan: total });
        else {
          const v = variants.find((x) => x.command === first)!;
          v.plan = Math.max(v.plan, total);
        }
        if (
          actor(n) !== u.id ||
          n.round !== s.round ||
          n.system?.result ||
          n.opportunities.length ||
          action.type === "endTurn" ||
          action.type === "pass" ||
          action.type === "opportunity"
        )
          continue;
        const hash = JSON.stringify([
          n.units,
          n.system?.flags,
          n.system?.push,
          n.system?.horses,
        ]);
        if (seen.has(hash)) continue;
        seen.add(hash);
        pool.push({
          state: n,
          first,
          score: total,
          visited: [...visited, key],
        });
      }
    }
    beam = pool.sort((a, b) => b.score - a.score).slice(0, w.width);
    if (!beam.length || count >= limit) break;
  }
  variants.sort((a, b) => b.plan - a.plan);
  if (!variants.length) return null;
  const take =
    c.level === 0
      ? Math.min(
          3,
          variants.filter((v) => v.plan >= variants[0].plan - 2).length,
        )
      : 1;
  const choice =
    variants[((c.seed + Math.imul(s.revision, 1664525)) >>> 0) % take];
  return { command: choice.command, variants, count };
}
