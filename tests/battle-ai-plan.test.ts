import { it, expect } from "vitest";
import {
  applyCommand,
  type BattleState,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import {
  fromCatalog,
  type Pinned,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
import { defaults } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
import {
  current,
  decide,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai";
import { approach } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai-plan";
import { standardBoard } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
import {
  encodeBattle,
  decodeBattle,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-save";

type Piece = [string, string, number, "blue" | "red"];
function position(pieces: Piece[], open?: string[]) {
  const id = "a".repeat(36);
  const units: Pinned["units"] = pieces.map(([troop, cell, facing, side]) => ({
    troop,
    cell,
    facing,
    side,
  }));
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  const cells = [...standardBoard].map((k) =>
    !open || open.includes(k) ? ("plain" as const) : ("mountain" as const),
  );
  const s = fromCatalog(
    { id, name: "Тест", fieldId: id, fieldVersion: 1, version: 1, units },
    { name: "Контроль", cells },
    { id: 5, hash: "test", rules },
    "plan",
  );
  s.turnIndex = s.order.indexOf(s.units[0].id);
  return s;
}
const config = { version: 2, seed: 1, level: 2, style: 3 } as const;
const decision = (s: BattleState) => decide(s, "blue", config)!;
it("Обход горного тупика сохраняет старую политику для версии 1", () => {
  let s = position(
    [
      ["СКо", "6,6", 0, "blue"],
      ["СПо", "6,3", 180, "red"],
    ],
    ["6,6", "5,6", "4,6", "4,5", "5,4", "5,3", "6,3"],
  );
  const start = current(s)!;
  expect(
    decide(s, "blue", { ...config, version: 1 })!.command.action.type,
  ).toBe("endTurn");
  const plan = approach(s, start, standardBoard);
  for (let i = 0; i < 6 && current(s)!.id === start.id; i++) {
    const command = decision(s).command;
    s = applyCommand(s, command);
    if (command.action.type === "move")
      expect(plan.steps.has(command.action.key)).toBe(true);
  }
  expect(plan.steps.get(s.units[0].cell)!).toBeLessThan(5);
});
it("Единственный проход для союзника влияет на оценку выхода стрелков из колонны", () => {
  const s = position(
    [
      ["Луч", "6,6", 300, "blue"],
      ["СПо", "6,1", 180, "red"],
      ["СКо", "6,7", 0, "blue"],
    ],
    ["6,7", "6,6", "5,6", "6,5", "6,4", "6,3", "6,2", "6,1"],
  );
  expect([...approach(s, current(s)!, standardBoard).lanes.keys()]).toEqual([
    "6,6",
    "6,5",
    "6,4",
  ]);
  function exit(b: BattleState) {
    return decision(b).variants.find(
      (v) => v.command.action.type === "move" && v.command.action.key === "5,6",
    )!.value.route;
  }
  const alone = structuredClone(s);
  alone.system!.flags[alone.units[2].id].status = "flee";
  expect(exit(s)).toBeGreaterThan(exit(alone));
});
it("Лучник отходит, разворачивается и стреляет", () => {
  let s = position([
    ["Луч", "6,6", 180, "blue"],
    ["СПо", "6,5", 0, "red"],
  ]);
  const sequence = [];
  for (let i = 0; i < 3; i++) {
    const c = decision(s).command;
    sequence.push(c.action.type);
    s = applyCommand(s, c);
  }
  expect(sequence).toEqual(["move", "rotate", "attack"]);
  expect(s.units[1].stats.health).toBeLessThan(
    defaults.troops.find((t) => t.id === "СПо")!.health,
  );
});
it("Кавалерия маневрирует при равнозначных заходах", () => {
  const s = position([
    ["ЛКа", "6,6", 0, "blue"],
    ["СКо", "6,4", 180, "red"],
  ]);
  const d = decision(s);
  expect(d.command.action.type).toBe("move");
  expect(decision(s).command).toEqual(d.command);
  expect(
    d.variants.filter((v) => v.command.action.type === "move").length,
  ).toBeGreaterThan(1);
});
it("Пехота выбирает открытую сторону цели по результату движка", () => {
  const s = position([
    ["СПо", "6,6", 0, "blue"],
    ["СКо", "5,5", 180, "red"],
    ["СКо", "6,5", 0, "red"],
  ]);
  expect(decision(s).command.action).toEqual({
    type: "attack",
    targetId: s.units[2].id,
  });
});
it("Загрузка v4 сохраняет вторую версию политики", () => {
  const s = position([
    ["ЛКа", "6,6", 0, "blue"],
    ["СКо", "6,4", 180, "red"],
  ]);
  s.turnIndex = 0;
  const c = { ...config, mode: "training", side: "blue" } as const;
  const save = decodeBattle(encodeBattle(s, [], s.system!.field, c));
  expect(save.computer).toEqual(c);
  expect(decide(save.state, "blue", save.computer!)).toEqual(
    decide(s, "blue", c),
  );
});

import {
  pairStats,
  simulate,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai-series";
import { weights } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai";
it("Обмен командирами повторяет начальное число в паре", () => {
  const first = { settings: config, weights: weights(config), troops: ["СПо"] };
  const second = { ...first, troops: ["СКо"] };
  const x = {
    field: { name: "Поле", cells: Array(195).fill("plain") },
    blue: first,
    red: second,
    scenario: "muster",
    rounds: 1,
    seed: 123,
    swap: true,
  };
  const rows = [0, 1, 2].map((i) => simulate(x, null, i));
  expect(rows.map((r) => r.seed)).toEqual([123, 123, 124]);
  expect(rows[1].blue.initial).toEqual(rows[0].red.initial);
  expect(pairStats(rows).complete).toBe(0);
  expect(simulate({ ...x, swap: false }, null, 1).seed).toBe(124);
});
it("Победы стороны и командира разделены, неполные пары не засчитываются", () => {
  const b = "Победа синих",
    r = "Победа красных";
  const rows = [b, b, r, r, b, r, r, b, b, null, b].map((result, i) => ({
    result,
    seed: i >> 1,
    flipped: i % 2 === 1,
  }));
  expect(pairStats(rows)).toEqual({
    complete: 4,
    blue: 1,
    red: 1,
    first: 1,
    second: 1,
  });
});
