import {
  standard,
  standardBoard,
  validField,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state.ts";
import assert from "node:assert/strict";
import {
  actor,
  applyCommand,
  initialBattle,
  destinations,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine.ts";
import {
  encodeBattle,
  decodeBattle,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-save.ts";
import { SCENARIOS } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/scenario-state.ts";
import * as ui from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-state.ts";

const cmd = (s, action) => ({
  battleId: s.battleId,
  revision: s.revision,
  actorId: actor(s),
  action,
});
function play({ state, commands }, action) {
  const c = cmd(state, action);
  const snapshot = structuredClone(state);
  const next = applyCommand(state, c);
  assert.deepEqual(state, snapshot);
  assert.equal(next.revision, state.revision + 1);
  assert.deepEqual(applyCommand(snapshot, c), next);
  assert.equal(applyCommand(next, c), next);
  const loaded = decodeBattle(encodeBattle(next, [...commands, c]));
  assert.deepEqual(loaded.state, next);
  assert.equal(applyCommand(loaded.state, c), loaded.state);
  return loaded;
}
const triggers = new Set();
for (const scenario of SCENARIOS) {
  let opening = { state: initialBattle(scenario.id, "test"), commands: [] };
  for (let i = 0; i < scenario.deployment.length; i++) {
    for (const branch of [0, 1, 2, 3, 4, 5, 6, 7]) {
      let game = opening;
      for (let j = 0; j <= 3; j++) {
        const choices = destinations(game.state, actor(game.state));
        const move = choices[(branch >> j) & 1] ?? choices[0];
        const end = j === 3 || !move;
        game = play(
          game,
          end ? { type: "endTurn" } : { type: "move", key: move.key },
        );
        while (game.state.opportunities.length) {
          triggers.add(game.state.opportunities[0].trigger);
          play(game, { type: "opportunity" });
          game = play(game, { type: "pass" });
        }
        if (end) break;
      }
    }
    opening = play(opening, { type: "endTurn" });
  }
  assert.equal(opening.state.round, 2);
}
assert.deepEqual([...triggers].sort(), ["arrive", "leave", "turn-end"]);
const timers = new Map();
let n = 0;
globalThis.window = {
  setTimeout(fn) {
    timers.set(++n, fn);
    return n;
  },
  clearTimeout(id) {
    timers.delete(id);
  },
};
ui.selectScenario("melee-lock");
ui.attackUnit();
ui.strikeUnit(ui.attackTargets.value[0].unitId);
const json = ui.saveTraining();
const hit = decodeBattle(json);
assert.equal(hit.state.revision, 1);
assert.equal(
  hit.state.units.find((u) => u.id === hit.commands[0].action.targetId).stats
    .health,
  52,
);
assert.ok(timers.size);
const stale = [...timers.values()];
ui.restoreTraining(json);
assert.equal(timers.size, 0);
for (const fn of stale) fn();
assert.equal(ui.saveTraining(), json);
assert.equal(ui.strike.value, null);
const accelerated = play(hit, { type: "accelerate" });
play(accelerated, { type: "rotate", facing: 60 });
for (const patch of [
  { version: 2 },
  { commands: [] },
  { commands: [...hit.commands, ...hit.commands] },
  { state: { ...hit.state, round: 99 } },
  { state: { ...hit.state, units: [] } },
  { commands: [{ ...hit.commands[0], actorId: "x" }] },
  { unexpected: true },
]) {
  assert.throws(() => ui.restoreTraining(JSON.stringify({ ...hit, ...patch })));
  assert.equal(ui.saveTraining(), json);
}
assert.throws(() => decodeBattle("{"));
assert.throws(() => decodeBattle(" ".repeat(2097153)));
console.log(
  "Battle replay, interruptions, stale timers and invalid imports passed",
);

{
  const field = {
    name: "Север",
    extra: ["0,-1", "1,-2"],
    cells: [...standard, "path", "plain"],
  };
  assert.ok(validField(field));
  for (const extra of [
    ["0,-1", "0,-1"],
    ["0,-1", "9,-9"],
    ["0,0", "0,-1"],
  ])
    assert.ok(!validField({ ...field, extra }));
  const state = initialBattle("melee-lock", "field-test");
  const json = encodeBattle(state, [], field);
  assert.deepEqual(decodeBattle(json).field, field);
  assert.throws(() => decodeBattle(json.replace("1,-2", "9,-9")));
  assert.throws(() =>
    decodeBattle(JSON.stringify({ version: 2, state, commands: [] })),
  );
  const unit = state.units.find((u) => u.id === actor(state));
  unit.cell = "0,0";
  unit.facing = 0;
  const move = cmd(state, { type: "move", key: "0,-1" });
  assert.equal(applyCommand(state, move), state);
  const next = applyCommand(
    state,
    move,
    new Set([...standardBoard, ...field.extra]),
  );
  assert.equal(next.units.find((u) => u.id === unit.id).cell, "0,-1");
  assert.equal(applyCommand(state, move), state);
}
