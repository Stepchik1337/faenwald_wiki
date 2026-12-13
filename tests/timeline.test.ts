import { it, expect } from "vitest";
import {
  fromCatalog,
  type Pinned,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
import {
  applyCommand,
  actor,
  type BattleCommand,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import {
  encodeBattle,
  decodeBattle,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-save";
import { timeline } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/timeline";
import {
  standard,
  type Field,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
import { defaults } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
it("Хроника · закреплённое поле и переходы между контрольными точками", () => {
  const field: Field = { name: "Берег", cells: standard.map(() => "plain") };
  const troop = defaults.troops.find((t) => t.cost !== null)!.id;
  const origin: Pinned = {
    id: crypto.randomUUID(),
    version: 1,
    name: "Проверка",
    fieldId: crypto.randomUUID(),
    fieldVersion: 2,
    units: [
      { side: "red", cell: "0,0", troop, facing: 180 },
      { side: "blue", cell: "6,8", troop, facing: 0 },
    ],
  };
  let s = fromCatalog(origin, field, null, "test");
  const cmds: BattleCommand[] = [];
  for (let j = 0; j < 68; j++) {
    const c: BattleCommand = {
      battleId: s.battleId,
      revision: s.revision,
      action: { type: "endTurn" },
      actorId: actor(s),
    };
    s = applyCommand(s, c);
    cmds.push(c);
  }
  const json = encodeBattle(s, cmds, field);
  const t = timeline(json);
  expect(t.frame(65).revision).toBe(65);
  expect(t.frame(31).revision).toBe(31);
  expect(t.frame(0).revision).toBe(0);
  expect(t.frame(68)).toEqual(s);
  expect(t.report.origin).toEqual(origin);
  expect(decodeBattle(json).state).toEqual(s);
  expect(() =>
    decodeBattle(json.replace('"cell":"6,8"', '"cell":"0,0"')),
  ).toThrow();
});
