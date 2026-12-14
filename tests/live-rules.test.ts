import { it, expect } from "vitest";
import {
  configure,
  adoptEdition,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign";
import {
  initialBattle,
  actor,
  applyCommand,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import {
  encodeBattle,
  decodeBattle,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-save";
import { defaults } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
import {
  newMuster,
  updateMuster,
  encodeField,
  presets,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";

function edition(id: number) {
  const rules = structuredClone(defaults);
  rules.params.ratio = 60;
  rules.inclusive = true;
  rules.params.boost = id;
  return { rules, id, hash: String(id) };
}
it.each([true, false])(
  "Применяет редакцию в ходе боя и воспроизводит смену при загрузке, прототип %s",
  (legacy) => {
    const start = initialBattle("line-clash", "test");
    const previous = legacy ? null : edition(1);
    if (previous) configure(start, previous);
    const command = {
      battleId: start.battleId,
      actorId: actor(start),
      revision: 0,
      action: { type: "endTurn" as const },
    };
    const before = applyCommand(start, command);
    expect(before.revision).toBe(1);
    const next = adoptEdition(before, edition(2));
    expect(actor(next)).toBe(actor(before));
    expect(next.units.map((u) => u.cell)).toEqual(
      before.units.map((u) => u.cell),
    );
    expect(next.system?.edition.id).toBe(2);
    expect(
      decodeBattle(
        encodeBattle(next, [command], undefined, [{ at: 1, previous }]),
      ).state,
    ).toEqual(next);
  },
);
it("Учитывает уже потерянное здоровье, не меняет завершённый бой", () => {
  const s = configure(initialBattle("line-clash", "test"), edition(1));
  const u = s.units[0];
  u.stats.health -= 2;
  const next = edition(2);
  next.rules.troops.find((t) => t.id === s.system!.flags[u.id].type)!.health +=
    5;
  expect(adoptEdition(s, next).units[0].stats.health).toBe(u.stats.health + 5);
  s.system!.result = "Конец";
  expect(adoptEdition(s, next)).toBe(s);
});
it.each([150000, 300000, 600000])(
  "Пересчитывает состав и готовность при бюджете %i",
  (gold) => {
    const m = newMuster(gold, encodeField(presets[1]), null);
    m.teams.red = { army: [[9, 0, 180]], ready: true, revision: 1 };
    updateMuster(m, edition(2));
    expect(m.teams.red).toEqual({
      army: [[9, 0, 180]],
      ready: false,
      revision: 2,
    });
    expect(m.edition?.id).toBe(2);
  },
);
