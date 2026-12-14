import { it, expect } from "vitest";
import {
  fieldMuster,
  price,
  compose,
  revise,
  musterBattle,
  capacities,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
import { defaults } from "@/domain/battle-rules";
import {
  timeline,
  type Recording,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/timeline";
import {
  applyCommand,
  actor,
  type BattleCommand,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import type { Field } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
const field: Field = {
  name: "Зоны",
  cells: Array(196).fill("plain"),
  extra: ["-1,0"],
  marks: {
    "-1,0": { kind: "red", text: "" },
    "6,12": { kind: "blue", text: "" },
  },
};
it("Пределы найма и расширенная зона", () => {
  const m = fieldMuster(150000, field, null);
  expect(capacities(field, defaults)).toEqual([1, 1]);
  expect(() => fieldMuster(100, field, null)).toThrow();
  expect(() =>
    fieldMuster(
      150000,
      { ...field, marks: { "1,1": { kind: "blue", text: "" } } },
      null,
    ),
  ).toThrow();
  expect(() => price(m, "red", [[0, 0, 180]])).toThrow();
  expect(() => price({ ...m, gold: 1 }, "red", [[0, 195, 180]])).toThrow();
  expect(() =>
    compose(m, "red", { format: "fw-roster-1", troops: ["unknown"] }),
  ).toThrow();
});
it("Сверка финала после сериализации и переходов по раундам", () => {
  const m = fieldMuster(150000, field, null);
  for (const side of ["red", "blue"] as const)
    revise(m, side, {
      army: compose(m, side, {
        format: "fw-roster-1",
        troops: [defaults.troops[0].id],
      }),
      ready: true,
      revision: 0,
    });
  const start = musterBattle(m, "local");
  const commands: BattleCommand[] = [];
  let state = start;
  for (let i = 0; i < 101; i++) {
    const c: BattleCommand = {
      battleId: start.battleId,
      revision: i,
      actorId: actor(state),
      action: { type: "endTurn" },
    };
    state = applyCommand(state, c);
    commands.push(c);
  }
  const r: Recording = JSON.parse(
    JSON.stringify({
      version: 1,
      start,
      state,
      field,
      commands,
      closed: true,
      players: {},
    }),
  );
  const t = timeline(r);
  expect(t.frame(0)).toEqual(start);
  expect(t.frame(35).revision).toBe(35);
  expect(t.frame(101)).toEqual(state);
  expect(t.report.status).toBe("closed");
  expect(t.report.reason).toBeNull();
  expect(() => timeline({ ...r, commands: commands.slice(1) })).toThrow();
  expect(() => timeline({ ...r, state: start })).toThrow();
});
