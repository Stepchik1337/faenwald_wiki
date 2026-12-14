// node --import tsx scripts/bench-battle.mjs
import { standardBoard } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state.ts";
import { zones } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster.ts";
for (const n of [195, 595, 1195]) {
  const keys = [
    ...standardBoard,
    ...Array.from({ length: n - 195 }, (_, i) => -i - 1 + ",0"),
  ];
  const field = {
    name: "Bench",
    cells: Array(n).fill("plain"),
    extra: keys.slice(195),
    marks: Object.fromEntries(
      keys.map((k, i) => [k, { kind: i % 2 ? "red" : "blue", text: "" }]),
    ),
  };
  const times = [];
  for (let j = 0; j < 12; j++) {
    const t = performance.now();
    const zone = zones(field);
    const valid = field.cells.filter((_, i) => zone("blue", i));
    if (valid.length !== Math.ceil(n / 2)) throw Error("zone");
    times.push(performance.now() - t);
  }
  console.log(n, times.sort((a, b) => a - b)[6].toFixed(3));
}
