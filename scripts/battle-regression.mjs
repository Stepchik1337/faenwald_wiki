import {counterURL} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/units/heraldry.ts";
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

import { configure } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign.ts";
import { defaults } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution.ts";
{
  const edition = { id: 1, hash: "test", rules: structuredClone(defaults) };
  edition.rules.params.ratio = 60;
  edition.rules.inclusive = false;
  const start = () =>
    configure(initialBattle("melee-lock", "rule-test"), edition);
  const state = start();
  assert.equal(actor(state), "blue-lpo");
  const boost = cmd(state, { type: "accelerate" });
  const next = applyCommand(state, boost);
  assert.equal(next.units.find((u) => u.id === actor(state)).left, 6);
  assert.equal(applyCommand(next, cmd(next, { type: "accelerate" })), next);
  assert.deepEqual(decodeBattle(encodeBattle(next, [boost])).state, next);
  const forged = JSON.parse(encodeBattle(next, [boost]));
  forged.state.system.edition.rules.algorithm = 3;
  assert.throws(() => decodeBattle(JSON.stringify(forged)));
  const duel = start(),
    attacker = duel.units.find((u) => u.id === actor(duel)),
    enemy = duel.units.find((u) => u.side === "red");
  attacker.cell = "0,1";
  attacker.facing = 0;
  enemy.cell = "0,0";
  enemy.facing = 180;
  attacker.left = 0;
  const attack = cmd(duel, { type: "attack", targetId: enemy.id });
  const hit = applyCommand(duel, attack);
  assert.notEqual(hit, duel);
  assert.equal(applyCommand(hit, cmd(hit, attack.action)), hit);
  attacker.left = 3;
  const wait = applyCommand(duel, cmd(duel, { type: "rotate", facing: 60 }));
  assert.equal(actor(wait), enemy.id);
  assert.equal(wait.units.find((u) => u.id === attacker.id).facing, 0);
  const resumed = applyCommand(wait, cmd(wait, { type: "opportunity" }));
  assert.equal(resumed.units.find((u) => u.id === attacker.id).facing, 60);
  assert.ok(resumed.spent.includes(enemy.id));
  assert.ok(
    applyCommand(resumed, cmd(resumed, { type: "endTurn" })).spent.includes(
      enemy.id,
    ),
  );
  const lose = applyCommand(duel, cmd(duel, { type: "surrender" }));
  assert.ok(lose.system.result);
  assert.equal(applyCommand(lose, cmd(lose, { type: "endTurn" })), lose);
  edition.rules.params.boost = 100;
  assert.equal(next.system.edition.rules.params.boost, 10);
  console.log(
    "Rules: activation, interrupts, edition pinning and v3 replay passed",
  );
}
{
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  rules.inclusive = true;
  rules.lineup.ЛПо = "ЛКа";
  const s = configure(initialBattle("line-clash", "cavalry"), {
    rules,
    id: 7,
    hash: "test",
  });
  const id = actor(s),
    u = s.units.find((v) => v.id === id);
  assert.equal(u.initiative, 5);
  const off = applyCommand(s, cmd(s, { type: "dismount" }));
  assert.equal(off.units.find((v) => v.id === id).stats.health, 80);
  assert.equal(off.system.horses[u.cell], "ЛКа");
  assert.match(counterURL(off.units.find(v=>v.id===id).code,u.side),/spearman_light/);
  const on = applyCommand(off, cmd(off, { type: "remount" }));
  assert.equal(on.units.find((v) => v.id === id).stats.health, 70);
  assert.match(counterURL(on.units.find(v=>v.id===id).code,u.side),/cavalry_light/);
}
{
  const rules = structuredClone(defaults);
  rules.params.ratio = 60;
  rules.inclusive = true;
  rules.winter = true;
  rules.params.ice = 100;
  const s = configure(initialBattle("line-clash", "ice"), {
    rules,
    id: 7,
    hash: "test",
  });
  const u = s.units.find((v) => v.id === actor(s));
  u.cell = "0,1";
  u.facing = 0;
  const key = "0,0",
    move = cmd(s, { type: "move", key });
  s.system.tiles[key] = "mountain";
  assert.equal(applyCommand(s, move), s);
  s.system.tiles[key] = "water";
  const cold = applyCommand(s, move);
  assert.deepEqual(cold, applyCommand(s, move));
  const v = cold.units.find((v) => v.id === u.id);
  assert.equal(v.cell, u.cell);
  assert.equal(v.stats.health, u.stats.health / 2);
  s.system.tiles[key] = "path";
  assert.equal(
    applyCommand(s, move).units.find((v) => v.id === u.id).left,
    2.5,
  );
  s.system.tiles[key] = "bog";
  u.left = 1;
  const partial = applyCommand(s, move);
  assert.equal(partial.system.flags[u.id].progress, 1000000);
  assert.equal(partial.units.find((v) => v.id === u.id).cell, u.cell);
}
{
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  rules.inclusive = false;
  const s = configure(
    initialBattle("melee-lock", "ruler"),
    { rules, id: 8, hash: "test" },
    undefined,
    ["red-sko"],
  );
  const u = s.units.find((v) => v.id === actor(s)),
    v = s.units.find((t) => t.id === "red-sko");
  u.cell = "0,1";
  u.facing = 0;
  v.cell = "0,0";
  v.stats.health = 1;
  const others = s.units.filter((t) => t.side === "red" && t !== v);
  others[0].cell = "1,0";
  others[0].stats.morale = 20;
  others[1].cell = "2,0";
  others[1].stats.morale = 20;
  const a = cmd(s, { type: "attack", targetId: v.id }),
    next = applyCommand(s, a);
  assert.equal(next.system.flags[v.id].status, "dead");
  assert.ok(others.every((t) => next.system.flags[t.id].status === "flee"));
  assert.equal(next.system.result, "Победа синих");
  assert.equal(next.system.log.filter((x) => x.includes("d3")).length, 1);
  assert.deepEqual(next, applyCommand(s, a));
  let peace = applyCommand(s, cmd(s, { type: "agree" }));
  assert.equal(applyCommand(peace, cmd(peace, { type: "agree" })), peace);
  for (
    let i = 0;
    i < 10 && peace.units.find((v) => v.id === actor(peace)).side === "blue";
    i++
  )
    peace = applyCommand(peace, cmd(peace, { type: "endTurn" }));
  assert.ok(applyCommand(peace, cmd(peace, { type: "agree" })).system.result);
}


// A timer from a stopped route must never submit a second step.
for (const cancel of [ui.stopMarch, () => ui.restoreTraining(json)]) {
  ui.restoreTraining(encodeBattle(initialBattle("line-clash", "march"), []));
  ui.toggleMove();
  const target = [...ui.movementRange.value.values()].find(
    (r) => !r.turns && r.cost === 2000000,
  );
  ui.moveUnit(target.key);
  await Promise.resolve();
  assert.equal(ui.marching.value, true);
  assert.equal(decodeBattle(ui.saveTraining()).state.revision, 1);
  const staleTimers = [...timers.values()];
  cancel();
  const stopped = ui.saveTraining();
  for (const fn of staleTimers) fn();
  await Promise.resolve();
  assert.equal(ui.marching.value, false);
  assert.equal(ui.saveTraining(), stopped);
}
