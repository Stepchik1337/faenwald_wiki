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

// Turn UI uses an activation key independent of movement, damage and revision.
{
  const { activationKey } = await import("../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine.ts");
  const s = initialBattle("line-clash", "turn-clock");
  const start = activationKey(s);
  s.revision++;
  assert.equal(activationKey(s), start);
  const reaction = structuredClone(s);
  reaction.opportunities.push({ attackerId: s.order[1], victimId: s.order[0], trigger: "leave" });
  assert.notEqual(activationKey(reaction), start);
  s.round++;
  assert.notEqual(activationKey(s), start);
}

// Current combat revision: partial squads, proportional damage, deterministic
// save/replay, and explicit compatibility with historical v3.
{
  const { impact, unitStrength } = await import("../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign.ts");
  const { resolve } = await import("../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/resolution.ts");
  const rules = structuredClone(defaults);
  rules.params.ratio = 60;
  rules.inclusive = true;
  const edition = { id: 12, hash: "linear", rules };
  const s = initialBattle("melee-lock", "strength-test");
  const id = "blue-lpo";
  const counts = Object.fromEntries(s.units.map(u => [u.id, u.id === id ? 50 : 100]));
  configure(s, edition, undefined, [], undefined, false, { version: 1, counts });
  const a = s.units.find(u => u.id === id);
  const d = s.units.find(u => u.side !== a.side);
  assert.equal(a.stats.health, 30);
  assert.equal(a.stats.attack, 10);
  assert.equal(a.stats.morale, 35);
  assert.equal(a.total, 3);
  assert.equal(unitStrength(s, id).effectiveCount, 50);
  const aType = rules.troops.find(t => t.id === "ЛПо");
  const dType = rules.troops.find(t => t.id === "СПо");
  const contact = { a: aType, b: dType, count: 50, health: 15, face: "front", mode: "melee", run: 0, cover: 0, origin: "plain", target: "plain", linear: true };
  assert.deepEqual(resolve(rules, contact).raw, [5, 3]);
  assert.deepEqual(resolve(rules, { ...contact, health: 0 }).raw, [0, 0]);
  assert.deepEqual(resolve(rules, { ...contact, health: 30 }).raw, [10, 6]);
  assert.deepEqual(resolve(rules, { ...contact, health: 7.5 }).raw, [2.5, 1.5]);
  assert.equal(resolve(rules, { ...contact, health: 7.5, linear: false }).raw[0], 5);
  a.stats.health = 15;
  assert.equal(unitStrength(s, id).effectiveCount, 25);
  assert.equal(unitStrength(s, id).attack, 5);
  assert.ok(impact(s, a, d, "melee").trace.some(line => line.includes("Боеспособность")));
  a.stats.health = 30;
  const c = cmd(s, { type: "endTurn" });
  const next = applyCommand(s, c);
  assert.deepEqual(decodeBattle(encodeBattle(next, [c])).state, next);
  const old = configure(initialBattle("melee-lock", "old-v3"), edition, undefined, [], undefined, false, null);
  const oldCommand = cmd(old, { type: "endTurn" });
  const oldNext = applyCommand(old, oldCommand);
  assert.equal(oldNext.system.combat, undefined);
  assert.deepEqual(decodeBattle(encodeBattle(oldNext, [oldCommand])).state, oldNext);
  assert.throws(() => configure(initialBattle("melee-lock", "bad-count"), edition, undefined, [], undefined, false, {version: 1, counts: {...counts, [id]: 101}}));
}

// All six facings, both row parities, empty cells, direct-fire obstruction,
// terrain/height, ammunition and crossbow cooldown use the same geometry.
{
  const { fireArea, targets } = await import("../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign.ts");
  const { forwardCone, frontDirections, neighborCell, cellKey } = await import("../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/hex/hex-layout.ts");
  const rules = structuredClone(defaults);
  rules.params.ratio = 60;
  rules.inclusive = true;
  const edition = {id: 13, hash: "sector", rules};
  const field = { name: "Пустая равнина", cells: standard.map(() => "plain") };
  const s = configure(initialBattle("ranged-test", "sector-test"), edition, field);
  const unit = s.units[0];
  const enemy = s.units.find(u => u.side !== unit.side);
  // Remove unrelated blockers while retaining valid state shape.
  for (const u of s.units) s.system.flags[u.id].status = u === unit || u === enemy ? "active" : "dead";
  enemy.cell = "0,0";
  const setType = type => { s.system.flags[unit.id].type = type; s.system.flags[unit.id].arrows = 8; };
  const ray = (key, direction, distance) => {
    let [col, row] = key.split(",").map(Number);
    for(let i=0;i<distance;i++) ({col,row}=neighborCell(col,row,direction));
    return cellKey(col,row);
  };
  for (const row of [6,7]) for (const facing of [0,60,120,180,240,300]) {
    unit.cell = "6," + row; unit.facing = facing;
    for (const type of ["Луч","Лонг"]) {
      setType(type);
      const keys = new Set(fireArea(s, unit.id).map(t => t.key));
      const expected = new Set(forwardCone(6,row,facing,4).filter(c=>c.distance>1).map(c=>cellKey(c.col,c.row)));
      assert.deepEqual(keys, expected);
    }
    setType("Арб");
    const direct = fireArea(s,unit.id);
    assert.equal(direct.length,4);
    assert.ok(direct.every(t=>t.mode === "direct"));
    const direction = frontDirections(facing)[0];
    enemy.cell = ray(unit.cell,direction,2);
    assert.equal(targets(s,unit.id).find(t=>t.unitId === enemy.id).mode,"direct");
    assert.ok(!fireArea(s,unit.id).some(t=>t.key === ray(unit.cell,direction,3)));
    enemy.cell = "0,0";
    setType("КЛуч");
    s.system.flags[unit.id].steps=0;
    assert.equal(fireArea(s,unit.id).length,3);
    s.system.flags[unit.id].steps=1;
    assert.equal(fireArea(s,unit.id).length,9);
    s.system.flags[unit.id].steps=0;
  }
  unit.cell="6,7"; unit.facing=0; setType("Арб");
  const direction=frontDirections(0)[0], near=ray(unit.cell,direction,1), far=ray(unit.cell,direction,2);
  s.system.tiles[near]="mountain";
  assert.ok(!fireArea(s,unit.id).some(t=>t.key===far));
  s.system.tiles[near]="plain";
  setType("Луч");
  s.system.tiles[far]="arcane";
  assert.ok(!fireArea(s,unit.id).some(t=>t.key===far && t.mode==="arc"));
  s.system.tiles[far]="plain";
  s.system.tiles[unit.cell]="hills";
  assert.ok(fireArea(s,unit.id).some(t=>t.key===ray(unit.cell,direction,5)));
  s.system.flags[unit.id].arrows=0;
  assert.deepEqual(fireArea(s,unit.id),[]);
  s.system.flags[unit.id].arrows=8;
  assert.notDeepEqual(fireArea(s,unit.id,60),fireArea(s,unit.id,0));
}
console.log("New combat: activation keys, strength, legacy replay and firing sectors passed");

// Durable Object stores the epoch once per activation, survives sync/reconnect
// and does not trust a timestamp supplied by the client.
{
  const { BattleRoomDO } = await import("../battle-worker.mjs");
  const values = new Map();
  const ctx = { storage: { kv: {
    get: key => structuredClone(values.get(key)),
    put: (key,value) => values.set(key,structuredClone(value)),
  } }, getWebSockets: () => [] };
  const room = "test", blue = {id:"b",name:"B"}, red = {id:"r",name:"R"};
  let time = 1700000000000;
  const now = Date.now;
  Date.now = () => time;
  try {
    const worker = new BattleRoomDO(ctx);
    const open = worker.process({ type:"create", room, scenario:"line-clash", side:"blue" },blue);
    assert.equal(open.turnStartedAt,null);
    time+=3000;
    const joined = worker.process({type:"join",room},red);
    assert.equal(joined.turnStartedAt,time);
    const start = joined.turnStartedAt;
    time+=2000;
    const sync = new BattleRoomDO(ctx).process({type:"sync",room},blue);
    assert.equal(sync.turnStartedAt,start);
    assert.equal(sync.serverTime,time);
    const side = joined.state.units.find(u=>u.id===actor(joined.state)).side;
    const user = side==="blue"?blue:red;
    const command = cmd(joined.state,{type:"endTurn"});
    const next = worker.process({type:"command",room,op:crypto.randomUUID(),command},user);
    assert.equal(next.state.revision,1);
    assert.equal(next.turnStartedAt,time);
    assert.notEqual(next.clockKey,joined.clockKey);
    time+=1000;
    const retry=worker.process({type:"command",room,op:crypto.randomUUID(),command},user);
    assert.equal(retry.turnStartedAt,next.turnStartedAt);
    const closed=worker.process({type:"close",room},blue);
    assert.equal(closed.turnStartedAt,null);
  } finally { Date.now=now; }
}
console.log("Authoritative network activation clock passed");
