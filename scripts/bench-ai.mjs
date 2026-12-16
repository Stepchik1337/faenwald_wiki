import {
  simulate,
  pairStats,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai-series.ts";
import { defaults } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution.ts";
import {
  presets,
  budgets,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster.ts";
import {
  current,
  decide,
  weights,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai.ts";
import {
  localArmy,
  recruit,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai-muster.ts";
// Test fixture only. Never published.
const rules = structuredClone(defaults);
rules.params.ratio = 50;
const field = presets[0],
  settings = { level: 1, style: 0, seed: 1 };
const blue = { settings, weights: weights(settings), troops: ["СПо"] };
for (const { gold } of budgets) {
  const edition = { id: 1, hash: "test", rules },
    m = { gold, edition, field };
  const s = localArmy(
    {
      gold,
      blue: recruit(m, "blue", settings),
      red: recruit(m, "red", settings),
    },
    field,
    edition,
    "trial",
  );
  const times = [];
  for (let i = 0; i < 11; i++) {
    const t = performance.now();
    decide(s, current(s).side, settings);
    times.push(performance.now() - t);
  }
  console.log(gold, s.units.length, times.sort((a, b) => a - b)[5], times[10]);
}
for (const scenario of ["melee-lock", "line-clash", "ranged-test", "muster"]) {
  const r = simulate(
    { field, scenario, blue, red: blue, seed: 1, rounds: 15, swap: false },
    rules,
    0,
  );
  console.log(scenario, r.round, r.result, r.stop, r.steps, r.actions, r.ms);
}

if (process.argv.includes("--series")) {
  const redSettings = { ...settings, style: 1 };
  const red = {
    settings: redSettings,
    weights: weights(redSettings),
    troops: ["СПо"],
  };
  const results = {},
    rows = [];
  let total = 0,
    steps = 0,
    ms = 0,
    flipped = 0;
  for (let i = 0; i < 100; i++) {
    const r = simulate(
      { field, scenario: "muster", blue, red, seed: 1, rounds: 20, swap: true },
      rules,
      i,
    );
    rows.push(r);
    const k = r.result ?? r.stop;
    results[k] = (results[k] ?? 0) + 1;
    total += r.round;
    ms += r.ms;
    steps += r.steps;
    flipped += Number(r.flipped);
  }
  console.log({
    pairs: pairStats(rows),
    results,
    flipped,
    steps,
    meanRounds: total / 100,
    ms,
  });
}

if (process.argv.includes("--initiative")) {
  const enemySettings = { ...settings, style: 1 };
  const red = {
    settings: enemySettings,
    weights: weights(enemySettings),
    troops: ["СПо"],
  };
  for (const blueFirst of [true, false]) {
    const stats = {};
    for (let i = 0; i < 10; i++) {
      const r = simulate(
        {
          field: { name: "Поле", cells: Array(195).fill("plain") },
          scenario: "muster",
          blue,
          red,
          seed: 1,
          rounds: 20,
          swap: true,
        },
        { ...rules, blueFirst },
        i,
      );
      const key = r.result ?? r.stop;
      stats[key] = (stats[key] ?? 0) + 1;
    }
    console.log({ blueFirst, stats });
  }
}
