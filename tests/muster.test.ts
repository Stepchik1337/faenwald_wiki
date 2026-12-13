import { expect, it } from "vitest";
import {
  newMuster,
  compose,
  price,
  musterBattle,
  revise,
  presets,
  encodeField,
  type Placement,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
import { defaults } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
import {
  actor,
  applyCommand,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
const map = encodeField(presets[1]);
it.each([150000, 300000, 600000])(
  "Сбор · бюджет %i, скрытая расстановка и воспроизводимый старт",
  (gold) => {
    const m = newMuster(gold, map, null);
    const army: Placement[] = Array.from({ length: gold / 25000 }, (_, i) => [
      9,
      i,
      180,
    ]);
    expect(price(m, "red", army)).toBe(gold);
    expect(() => price(m, "red", [...army, [0, 38, 180]])).toThrow(/золота/);
    revise(m, "red", { revision: 0, ready: true, army });
    expect(() => musterBattle(m, "test")).toThrow();
    expect(() =>
      revise(m, "red", { revision: 0, ready: false, army }),
    ).toThrow();
    expect(() =>
      revise(m, "red", { revision: 1, ready: false, army: [] }),
    ).toThrow();
    revise(m, "red", { revision: 1, ready: false, army });
    revise(m, "red", { revision: 2, ready: true, army });
    revise(m, "blue", { revision: 0, ready: true, army: [[6, 156, 0]] });
    const s = musterBattle(m, "test");
    expect(s).toEqual(musterBattle(m, "test"));
    expect(s.units.length).toBe(army.length + 1);
    expect(actor(s)).toBe("blue-156");
    expect(
      applyCommand(s, {
        actorId: actor(s),
        battleId: "test",
        revision: 0,
        action: { type: "endTurn" },
      }).revision,
    ).toBe(1);
  },
);
it("Нельзя подменить бюджет, цену, зону, занять один гекс дважды или начать пустой армией", () => {
  expect(() => newMuster(0, map, null)).toThrow();
  expect(() =>
    newMuster(150000, { ...map, terrain: "8".repeat(195) }, null),
  ).toThrow();
  const m = newMuster(150000, map, null);
  m.field.cells[1] = "water";
  const invalid: Placement[][] = [
    [],
    [[0, 1, 0]],
    [[0, 50, 0]],
    [[0, 156, 0]],
    [[0, 3, 99]],
    [
      [0, 0, 0],
      [1, 0, 0],
    ],
    [[11, 0, 0]],
    [[8, 0, 0]],
    [[999, 0, 0]],
  ];
  for (const army of invalid)
    expect(() =>
      revise(m, "red", { revision: 0, army, ready: true }),
    ).toThrow();
  expect(m.teams.red).toEqual({ army: [], ready: false, revision: 0 });
});
it("Устав фиксирует цену, тип, карту и инициативу нанятого отряда", () => {
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  rules.inclusive = true;
  rules.troops[6].cost = 12345;
  const m = newMuster(150000, map, { id: 5, hash: "test", rules });
  revise(m, "blue", { revision: 0, ready: true, army: [[6, 160, 0]] });
  revise(m, "red", { revision: 0, ready: true, army: [[1, 5, 180]] });
  expect(price(m, "blue", m.teams.blue.army)).toBe(12345);
  const s = musterBattle(m, "test");
  expect(s.system?.flags["blue-160"].type).toBe("ЛКа");
  expect(s.system?.tiles["0,7"]).toBe("water");
  expect(s.units[0].left).toBe(5);
});

it("Шаблоны проверяются заново для каждой стороны", () => {
  const m = newMuster(150000, map, null);
  const file = {
    format: "fw-roster-1",
    troops: [defaults.troops[9].id],
    cost: 0,
  };
  for (const side of ["red", "blue"] as const)
    expect(price(m, side, compose(m, side, file))).toBe(25000);
  expect(() => compose(m, "blue", { ...file, troops: ["unknown"] })).toThrow(
    /недоступен/,
  );
  expect(() =>
    compose(m, "blue", { ...file, troops: Array(7).fill(file.troops[0]) }),
  ).toThrow(/золота/);
});
