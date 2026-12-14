import { it, expect } from "vitest";
import {
  snapshot,
  outcome,
  type BattleInput,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/transfer";
import { initialBattle } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
it("Закрытие не присуждает победу", () => {
  const s = initialBattle("line-clash", "local");
  expect(outcome(s, false).status).toBe("ongoing");
  const r = outcome(s, true);
  expect(r.reason).toBeNull();
  expect(r.status).toBe("closed");
  expect(r.units[0].stats).not.toBe(s.units[0].stats);
});
it("Тренировки изолированы от стратегических армий", () => {
  const formation = {
    id: "a",
    cell: "1,0",
    troopId: "a",
    rank: null,
    soldiers: null,
    recruitedFrom: null,
    facing: 0,
  };
  const input: BattleInput = {
    version: 1,
    id: "1",
    edition: null,
    context: "training",
    fieldVersion: "1",
    red: {
      version: 1,
      source: { kind: "training", budget: 150000 },
      side: "red",
      formations: [formation],
    },
    blue: {
      version: 1,
      side: "blue",
      source: { kind: "template", id: "a" },
      formations: [{ ...formation, id: "b", cell: "0,0" }],
    },
  };
  expect(snapshot(input).red).not.toBe(input.red);
  input.red.source = {
    kind: "strategic",
    stateId: "s",
    commanderId: null,
    armyId: "a",
    revision: 1,
  };
  expect(() => snapshot(input)).toThrow();
});
