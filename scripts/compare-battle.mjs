import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
// Standalone comparison process. Advance timers deterministically without playing UI animations.
globalThis.fetch = async () => Response.json(null);
let tick = 0;
const jobs = new Map();
globalThis.window = {
  setTimeout(fn, ms) {
    jobs.set(++tick, { fn, ms });
    return tick;
  },
  clearTimeout(i) {
    jobs.delete(i);
  },
};
function drain() {
  for (let k = 0; jobs.size && k < 30; k++) {
    const [key, { fn }] = [...jobs].sort((a, b) => a[1].ms - b[1].ms)[0];
    jobs.delete(key);
    fn();
  }
}
async function sample(root) {
  const dir = resolve(root, "packages/faenwald-battle-prototyp-v2/src/state");
  const s = await import(pathToFileURL(dir + "/battle-state.ts").href),
    { SCENARIOS } = await import(pathToFileURL(dir + "/scenario-state.ts").href);
  const result = [];
  const state = () => ({
    order: s.turnQueue.value.map((u) => u.id),
    rows: s.battleUnits.value,
    ap: s.movesLeftOf(s.activeUnit.value.id),
    formation: s.formationLinks.value,
    movement: s.movement.value,
    op: s.opportunityUnits.value.map((u) => u.id),
  });
  async function reset(id, n) {
    await s.selectScenario(id === "line-clash" ? "melee-lock" : "line-clash");
    await s.selectScenario(id);
    for (let i = 0; i < n; i++) s.endTurn();
  }
  for (const { id, deployment } of SCENARIOS) {
    for (let n = 0; n < deployment.length; n++) {
      await reset(id, n);
      const start = state();
      s.attackUnit();
      const targets = s.attackTargets.value;
      let strike = null;
      if (targets.length) {
        s.strikeUnit(targets[0].unitId);
        strike = s.strike.value;
        drain();
      }
      const hit = state();
      await reset(id, n);
      s.accelerateUnit();
      const fast = state();
      s.toggleRotate();
      s.rotateUnit(60);
      const rotated = state();
      await reset(id, n);
      s.toggleMove();
      const moves = s.moveTargets.value;
      const steps = [];
      for (const m of moves) {
        await reset(id, n);
        s.toggleMove();
        s.moveUnit(m.key);
        const interrupt = state();
        drain();
        const arrived = state();
        if (!s.opportunityOpen.value) s.endTurn();
        const final = state();
        if (s.opportunityOpen.value) {
          s.strikeUnit(s.opportunityVictimId.value);
          drain();
        }
        steps.push({ interrupt, arrived, final, resumed: state() });
      }
      // Exercise additional legal paths including interrupts at turn end.
      const paths = [];
      for (let branch = 0; branch < 8; branch++) {
        await reset(id, n);
        const events = [];
        for (let k = 0; k < 3; k++) {
          s.toggleMove();
          const choices = s.moveTargets.value;
          const destination = choices[(branch >> k) & 1] ?? choices[0];
          if (!destination) break;
          s.moveUnit(destination.key);
          for (
            let j = 0;
            s.opportunityOpen.value && j < deployment.length;
            j++
          ) {
            events.push({
              phase: s.movement.value ? "arrive" : "leave",
              units: state().op,
            });
            s.endTurn();
          }
          drain();
        }
        s.endTurn();
        if (s.opportunityOpen.value)
          events.push({ phase: "turn-end", units: state().op });
        paths.push(events);
      }
      result.push({
        id,
        n,
        start,
        targets,
        strike,
        hit,
        fast,
        rotated,
        moves,
        steps,
        paths,
      });
    }
  }
  return JSON.parse(JSON.stringify(result));
}
const actual = await sample("vendor/faenwald-battle");
if (process.argv[2]) {
  const original = await sample(process.argv[2]);
  assert.deepEqual(actual, original);
}
// BTL-01 fixture digest from upstream 3ac4e24 with the same deterministic clock.
assert.equal(
  createHash("sha256")
    .update(JSON.stringify(actual, null, 1))
    .digest("hex"),
  "e63c7561eec2b2ca9bf02ff89b8baef03f32394a01dafa8b34267e654b36c6d2",
);
if (process.argv[3])
  writeFileSync(process.argv[3], JSON.stringify(actual, null, 1));
console.log(
  "identical",
  actual.length,
  actual.filter((s) => s.strike).length,
  actual.filter((s) => s.start.formation.length).length,
  actual
    .flatMap((s) => s.steps)
    .filter(
      (x) => x.interrupt.op.length || x.arrived.op.length || x.final.op.length,
    ).length,
);

console.log("Phases:", [
  ...new Set(actual.flatMap((x) => x.paths.flat()).map((x) => x.phase)),
]);
