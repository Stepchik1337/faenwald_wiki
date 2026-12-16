import { current, decide, type Settings, type Weights } from "./ai";
import { applyCommand, initialBattle } from "./battle-engine";
import { configure } from "./campaign";
import { compose, type Side } from "./muster";
import { localArmy } from "./ai-muster";
import type { BattleRuleset } from "./constitution";
import { standardBoard, type Field } from "./grid-state";
export type Commander = {
  settings: Settings;
  weights: Weights;
  troops: string[];
};
export type Experiment = {
  field: Field;
  scenario: string;
  blue: Commander;
  red: Commander;
  rounds: number;
  seed: number;
  swap: boolean;
};
export function simulate(
  x: Experiment,
  rules: BattleRuleset | null,
  index: number,
) {
  const start = performance.now(),
    seed = (x.seed + (x.swap ? Math.floor(index / 2) : index)) >>> 0,
    id = "experiment-" + seed;
  const edition = rules ? { id: 0, hash: "experiment", rules } : null;
  const { field, scenario } = x;
  const flipped = x.swap && index % 2 === 1;
  const sides = flipped ? { blue: x.red, red: x.blue } : x;
  const setup = { field, edition, gold: 600000 };
  const army = (side: Side) =>
    compose(setup, side, { format: "fw-roster-1", troops: sides[side].troops });
  let s =
    scenario === "muster"
      ? localArmy(
          { gold: setup.gold, blue: army("blue"), red: army("red") },
          field,
          edition,
          id,
        )
      : initialBattle(scenario, id);
  if (edition && scenario !== "muster") configure(s, edition, field);
  const initial = s.units;
  const cells = new Set([...standardBoard, ...(field.extra ?? [])]);
  const damage = { blue: 0, red: 0 },
    received = { blue: 0, red: 0 };
  const actions: Record<string, number> = {};
  let reason = "Лимит раундов",
    computations = 0;
  while (!s.system?.result && s.round <= Math.min(60, x.rounds)) {
    if (s.revision >= 1500 || computations >= 40000) {
      reason = "Лимит расчётов";
      break;
    }
    if (performance.now() - start > 30000) {
      reason = "Лимит времени";
      break;
    }
    const side = current(s)!.side,
      c = sides[side];
    const d = decide(s, side, { ...c.settings, seed }, cells, c.weights);
    if (!d) {
      reason = "Нет решения";
      break;
    }
    computations += d.count;
    const n = applyCommand(s, d.command, cells, (a, b, v) => {
      damage[s.units.find((u) => u.id === a)!.side] += v;
      received[s.units.find((u) => u.id === b)!.side] += v;
    });
    if (n === s) {
      reason = "Команда отклонена";
      break;
    }
    const k = d.command.action.type;
    actions[k] = (actions[k] ?? 0) + 1;
    s = n;
  }
  function summary(side: Side) {
    const army = s.units.filter((u) => u.side === side);
    const active = army.filter((u) =>
      s.system ? s.system.flags[u.id].status === "active" : u.stats.health > 0,
    );
    return {
      initial: initial.filter((u) => u.side === side).map((u) => u.title),
      active: active.map((u) => u.id),
      out: army.filter((u) => !active.includes(u)).map((u) => u.id),
      damage: damage[side],
      received: received[side],
      morale:
        active.reduce((a, u) => a + u.stats.morale, 0) /
        Math.max(1, active.length),
    };
  }
  return {
    seed,
    flipped,
    round: Math.min(x.rounds, s.round),
    steps: s.revision,
    computations,
    ms: Math.round(performance.now() - start),
    result: s.system?.result || null,
    stop: s.system?.result ? null : reason,
    actions,
    blue: summary("blue"),
    red: summary("red"),
  };
}

export function pairStats(
  rows: Pick<ReturnType<typeof simulate>, "result" | "flipped" | "seed">[],
) {
  let complete = 0,
    blue = 0,
    red = 0,
    first = 0,
    second = 0;
  for (let i = 1; i < rows.length; i += 2) {
    const a = rows[i - 1],
      b = rows[i];
    if (a.flipped || !b.flipped || a.seed !== b.seed || !a.result || !b.result)
      continue;
    complete++;
    if (a.result === "Победа синих" && b.result === "Победа синих") blue++;
    if (a.result === "Победа красных" && b.result === "Победа красных") red++;
    if (a.result === "Победа синих" && b.result === "Победа красных") first++;
    if (a.result === "Победа красных" && b.result === "Победа синих") second++;
  }
  return { complete, blue, red, first, second };
}
