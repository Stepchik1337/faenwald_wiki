import { it, expect } from "vitest";
import {
  applyCommand,
  initialBattle,
  type BattleCommand,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import { configure } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign";
import {
  defaults,
  type Edition,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
import { timeline } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/timeline";
import {
  encodeBattle,
  decodeBattle,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-save";
import {
  current,
  decide,
  type Computer,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai";
import {
  recruit,
  localArmy,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai-muster";
import {
  price,
  budgets,
  presets,
  zones,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
const field = presets[1];
const cfg: Computer = {
  version: 1,
  level: 1,
  style: 0,
  seed: 17,
  side: "red",
  mode: "training",
};
function rules(algorithm: 2 | 3): Edition {
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  rules.algorithm = algorithm;
  return { id: 1, hash: "test", rules };
}
it.each([null, 2, 3] as const)(
  "Тренировка, неизменность, стороны, реакции, запись и повтор %s",
  (algorithm) => {
    let s = initialBattle("melee-lock", "test");
    if (algorithm) configure(s, rules(algorithm), presets[0]);
    const commands: BattleCommand[] = [];
    let rotations = 0;
    for (let i = 0; i < 32 && !s.system?.result; i++) {
      const before = structuredClone(s),
        side = current(s)!.side;
      expect(decide(s, side === "red" ? "blue" : "red", cfg)).toBeNull();
      const d = decide(s, side, cfg)!;
      expect(s).toEqual(before);
      if (i === 0) {
        if (s.system) before.system!.seed += 1;
        expect(decide(before, side, cfg)).toEqual(d);
        for (const alt of d.variants)
          expect(applyCommand(s, alt.command).revision).toBe(s.revision + 1);
      }
      rotations = d.command.action.type === "rotate" ? rotations + 1 : 0;
      expect(rotations).toBeLessThan(6);
      const next = applyCommand(s, d.command);
      expect(next.revision).toBe(i + 1);
      expect(applyCommand(next, d.command)).toBe(next);
      commands.push(d.command);
      s = next;
    }
    const json = encodeBattle(s, commands, field, cfg);
    expect(decodeBattle(json).computer).toEqual(cfg);
    expect(timeline(json).frame(commands.length)).toEqual(s);
    if (s.system) {
      s.system.result = "Тест";
      expect(decide(s, current(s)!.side, cfg)).toBeNull();
    }
  },
);
it("Внеочередная реакция не передаёт управление основной активации", () => {
  const s = initialBattle("melee-lock", "reaction");
  const u = current(s)!,
    v = s.units.find((x) => x.side !== u.side)!;
  s.opportunities.push({ victimId: u.id, attackerId: v.id, trigger: "leave" });
  expect(decide(s, u.side, cfg)).toBeNull();
  expect(["opportunity", "pass"]).toContain(
    decide(s, v.side, cfg)!.command.action.type,
  );
});
it.each(budgets)("Скрытый набор и цена $gold", ({ gold }) => {
  for (const edition of [null, rules(3)]) {
    const setup = { gold, field, edition };
    const red = recruit(setup, "red", cfg),
      blue = recruit(setup, "blue", { ...cfg, style: 3 });
    const hidden = {
      ...setup,
      get teams(): never {
        throw Error("Скрытые данные");
      },
    };
    expect(recruit(hidden, "red", cfg)).toEqual(red);
    expect(price(setup, "red", red)).toBeLessThanOrEqual(gold);
    expect(red.every((p) => zones(field)("red", p[1]))).toBe(true);
    const roster = { gold, red, blue };
    const s = localArmy(roster, field, edition, "recruit");
    const t = performance.now();
    const d = decide(s, current(s)!.side, cfg)!;
    console.info(
      gold,
      s.units.length,
      edition?.rules.algorithm ?? 1,
      d.count,
      Math.round(performance.now() - t),
      "мс",
    );
    const n = applyCommand(s, d.command);
    const json = encodeBattle(n, [d.command], field, {
      ...cfg,
      mode: "muster",
      roster,
    });
    expect(decodeBattle(json).state).toEqual(n);
    expect(timeline(json).report.players?.red).toBe("Компьютер");
  }
});

import { simulate } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai-series";
import { weights } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/ai";
it("Серия · предел раундов не даёт победу, повтор воспроизводим", () => {
  const blue = { settings: cfg, weights: weights(cfg), troops: ["СПо"] };
  const x = {
    field: presets[0],
    blue,
    red: blue,
    scenario: "muster",
    rounds: 1,
    seed: 12,
    swap: true,
  };
  const stopped = simulate(x, null, 1);
  expect(stopped).toMatchObject({
    flipped: true,
    stop: "Лимит раундов",
    result: null,
  });
  const trial = { ...x, rounds: 20 };
  const a = simulate(trial, rules(3).rules, 0),
    b = simulate(trial, rules(3).rules, 0);
  expect({ ...a, ms: 0 }).toEqual({ ...b, ms: 0 });
  expect(a.result).toBeTruthy();
  expect(a.blue.damage).toBeCloseTo(a.red.received);
});
