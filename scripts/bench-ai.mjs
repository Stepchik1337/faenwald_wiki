import { simulate } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai-series.ts";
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
