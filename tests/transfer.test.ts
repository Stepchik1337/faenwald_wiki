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

import {
  readBattleInput,
  readBattleOutcome,
  readDecision,
} from "@/domain/battle-transfer";
it("Кампания привязывает судейское решение к одному бою и его формированиям", () => {
  const army = (side: "red" | "blue", cell: string) => ({
    version: 1,
    side,
    source: {
      kind: "strategic",
      stateId: "s" + side,
      armyId: side,
      revision: 0,
      commanderId: null,
    },
    formations: [
      {
        id: side,
        troopId: "t",
        rank: null,
        soldiers: null,
        recruitedFrom: null,
        cell,
        facing: 0,
      },
    ],
  });
  const source = readBattleInput(
    JSON.parse(
      JSON.stringify({
        version: 1,
        context: "campaign",
        id: "match",
        fieldVersion: "map-v1",
        edition: null,
        red: army("red", "1,0"),
        blue: army("blue", "0,0"),
      }),
    ),
  );
  const result = {
    version: 1,
    battleId: "match",
    revision: 9,
    scenario: "catalog",
    round: 3,
    rules: null,
    status: "resolved",
    reason: "Прекращено по соглашению",
    units: [
      {
        id: "blue",
        side: "blue",
        cell: "0,0",
        stats: { attack: 2, health: 1, morale: 3 },
      },
    ],
  };
  const data = {
    version: 1,
    result,
    judgeId: "j",
    decidedAt: "2026-01-01T12:00:00Z",
    formations: ["blue", "red"].map((id) => ({
      id,
      losses: 0,
      returned: 0,
      prisoners: 0,
    })),
  };
  expect(readDecision(JSON.parse(JSON.stringify(data)), source).key).toBe(
    "battle:v1:match",
  );
  expect(() =>
    readBattleOutcome({ ...result, battleId: "other" }, source),
  ).toThrow();
  expect(() =>
    readBattleOutcome({ ...result, status: "closed" }, source),
  ).toThrow();
  expect(() =>
    readDecision(
      { ...data, formations: [data.formations[0], data.formations[0]] },
      source,
    ),
  ).toThrow();
  expect(() =>
    readDecision(
      { ...data, result: { ...result, status: "closed", reason: null } },
      source,
    ),
  ).toThrow();
  expect(() =>
    readBattleInput({
      ...source,
      red: { ...source.red, source: { ...source.red.source, revision: -1 } },
    }),
  ).toThrow();
  expect(() => readBattleInput({ ...source, treasury: 42 })).toThrow();
});
