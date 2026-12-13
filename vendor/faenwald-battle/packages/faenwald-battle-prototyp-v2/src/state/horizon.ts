import { destinations, type BattleState } from "./battle-engine";
import { rotationCost, ticks } from "./campaign";
import { standardBoard } from "./grid-state";

export type Route = {
  key: string;
  cost: number;
  facing: number;
  turns: number;
  previous?: Route;
  pivot: boolean;
};

// Project only the movement fields read by destinations. No commands, random
// rolls, interruptions or state changes are issued by the preview.
export function horizon(s: BattleState, id: string, cells = standardBoard) {
  const routes = new Map<string, Route>();
  const original = s.units.find((u) => u.id === id);
  if (!original || !original.left || s.opportunities.length || s.system?.result)
    return routes;
  const u = { ...original };
  const flags = s.system && { ...s.system.flags[id] };
  const system = s.system &&
    flags && { ...s.system, flags: { ...s.system.flags, [id]: flags } };
  const sim = {
    ...s,
    system,
    units: s.units.map((v) => (v.id === id ? u : v)),
  };
  const budget = ticks(u.left);
  const initial = s.system?.flags[id];
  const pending = new Map<number, Route[]>();
  const best = new Map<string, number>();
  function offer(r: Route) {
    // Paid turns have identical future costs. Keep distinct free-turn
    // allowances and distinguish the starting tile with prepaid progress.
    const free = system
      ? Math.max(0, system.edition.rules.params.free - initial!.turns - r.turns)
      : 0;
    const key = [r.key, r.facing, free, !!r.previous].join("/");
    if ((best.get(key) ?? Infinity) <= r.cost) return;
    best.set(key, r.cost);
    const bucket = pending.get(r.cost) ?? [];
    bucket.push(r);
    pending.set(r.cost, bucket);
  }
  offer({ key: u.cell, cost: 0, facing: u.facing, turns: 0, pivot: false });
  while (pending.size) {
    let price = Infinity;
    for (const cost of pending.keys()) price = Math.min(price, cost);
    const bucket = pending.get(price)!;
    pending.delete(price);
    for (const r of bucket) {
      if (r.previous && r.key !== original.cell && !routes.has(r.key))
        routes.set(r.key, r);
      if (price >= budget) continue;
      u.cell = r.key;
      u.facing = r.facing;
      if (flags && initial) {
        flags.steps = initial.steps + Number(!!r.previous);
        flags.turns = initial.turns + r.turns;
      }
      const turn = system
        ? ticks(rotationCost({ ...sim, system }, u))
        : ticks(1);
      // One turn can select any orientation. A second consecutive
      // turn cannot improve the cost of the next step.
      for (const facing of [r.facing, 0, 60, 120, 180, 240, 300].filter(
        (v, i, a) => a.indexOf(v) === i,
      )) {
        const pivot = facing !== r.facing;
        const spent = price + (pivot ? turn : 0);
        if (spent >= budget) continue;
        u.left = (budget - spent) / 1e6;
        u.facing = facing;
        if (flags && initial)
          flags.progress = r.previous || pivot ? 0 : initial.progress;
        for (const step of destinations(sim, id, cells)) {
          const cost = spent + (step.cost ?? ticks(1));
          if (cost <= budget)
            offer({
              key: step.key,
              cost,
              facing,
              turns: r.turns + Number(pivot),
              previous: r,
              pivot,
            });
        }
      }
    }
  }
  return routes;
}

// A route is local intent. Only ordinary engine commands cross the wire.
export function marchOrders(destination: Route) {
  const steps: Route[] = [];
  for (let r: Route | undefined = destination; r?.previous; r = r.previous)
    steps.push(r);
  return steps.reverse().flatMap((step) => {
    const move = { type: "move" as const, key: step.key };
    return step.pivot
      ? [{ type: "rotate" as const, facing: step.facing }, move]
      : [move];
  });
}
