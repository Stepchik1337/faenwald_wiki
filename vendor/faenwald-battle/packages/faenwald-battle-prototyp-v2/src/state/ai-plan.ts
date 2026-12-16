import { type BattleState, targetsForUnit } from "./battle-engine";
import { geometry, neighbours, standardBoard } from "./grid-state";
import { openTile } from "./muster";
import { bearingBetween, frontDirections } from "../hex/hex-layout";
import type { Weights } from "./ai";

type Unit = BattleState["units"][number];
export function approach(
  s: BattleState,
  actor: Unit,
  cells: ReadonlySet<string>,
) {
  const sys = s.system;
  const available = sys
    ? new Set(
        [...standardBoard, ...(sys.field.extra ?? [])].filter((_, i) =>
          openTile(sys.field, sys.edition.rules, i),
        ),
      )
    : cells;
  const adjacent = (cell: string) => {
    const { col, row } = geometry(cell);
    return neighbours(col, row).filter((k) => available.has(k));
  };
  const active = s.units.filter((u) =>
    sys ? sys.flags[u.id].status === "active" : u.stats.health > 0,
  );
  const friends = active.filter(
    (u) => u.side === actor.side && u.id !== actor.id,
  );
  // A gradient to the nearest visible front. Only applyCommand determines if a step is legal.
  const queue = active.filter((u) => u.side !== actor.side).map((u) => u.cell);
  const steps = new Map(queue.map((k) => [k, 0]));
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i];
    for (const n of adjacent(key))
      if (!steps.has(n)) {
        steps.set(n, steps.get(key)! + 1);
        queue.push(n);
      }
  }
  function forward(cell: string) {
    return adjacent(cell).filter(
      (k) => steps.has(k) && steps.get(k)! < steps.get(cell)!,
    );
  }
  // Preserve the sole advancing lane for nearby allies, particularly those still to act.
  const lanes = new Map<string, number>();
  for (const ally of friends) {
    const waiting =
      s.order.indexOf(ally.id) > s.turnIndex && !sys?.flags[ally.id].done;
    let cursor = ally.cell;
    for (let depth = 0; depth < 3; depth++) {
      const options = forward(cursor);
      if (options.length !== 1 || steps.get(cursor)! <= 1) break;
      const key = options[0];
      if (adjacent(key).length > 4) break;
      lanes.set(key, Math.max(lanes.get(key) ?? 0, waiting ? 1 : 0.5));
      cursor = key;
    }
  }
  return { steps, lanes, forward };
}
export type Plan = ReturnType<typeof approach>;
export function coordination(p: Plan, s: BattleState, u: Unit, w: Weights) {
  const step = p.steps.get(u.cell);
  if (step === undefined) return 0;
  const sys = s.system,
    flags = sys?.flags[u.id];
  const group =
    sys?.edition.rules.troops.find((t) => t.id === flags?.type)?.group ??
    u.kind;
  const bow = group === "bow" && (!flags || flags.arrows > 0);
  const { col, row } = geometry(u.cell);
  const directions = frontDirections(u.facing);
  const ahead = p.forward(u.cell).some((key) => {
    const v = geometry(key);
    return directions.includes(
      Math.round(bearingBetween(col, row, v.col, v.row)),
    );
  });
  const firing = bow && targetsForUnit(s, u.id).length > 0;
  const reserve = (p.lanes.get(u.cell) ?? 0) * (bow ? 22 : !u.left ? 7 : 2);
  const gap = bow
    ? Math.max(0, step - (sys?.edition.rules.params.range ?? 3))
    : step;
  return (
    -gap * 10 * w.advance +
    (ahead && step > 1 ? 3 : 0) * w.position +
    (firing ? 6 : 0) * w.position -
    reserve * w.support -
    (bow && step === 1 ? 10 : 0) * w.safety
  );
}
