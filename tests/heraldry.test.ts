import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  arc,
  token,
  rankText,
  ratio,
  symbols,
  detail,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/units/heraldry";
import { badgesFor } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/units/badges";
import {
  actor,
  applyCommand,
  initialBattle,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import { defaults } from "@/domain/battle-rules";
import { configure } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign";
it("13 независимых символов, стороны и безопасное наследование", () => {
  expect(defaults.troops.map((t) => t.id)).toEqual(Object.keys(symbols));
  expect(Object.values(symbols)).toEqual([
    "spearman_light",
    "spearman_medium",
    "spearman_heavy",
    "infantry_light",
    "infantry_medium",
    "infantry_heavy",
    "cavalry_light",
    "cavalry_medium",
    "cavalry_heavy",
    "archer",
    "horse_archer",
    "longbowman",
    "crossbowman",
  ]);
  for (const code of Object.keys(symbols))
    for (const side of ["red", "blue", "neutral"] as const) {
      const path = token(code, side);
      expect(path).toContain("/" + side + "/");
      expect(readFileSync("public" + path).toString("ascii", 8, 12)).toBe(
        "WEBP",
      );
    }
  expect(token("наследник", "red", "КЛуч")).toEqual(token("КЛуч", "red"));
  expect(token("__proto__")).toMatch(/neutral\/custom_unit.webp$/);
  expect(token("../../")).toEqual(token(""));
});
it("Направление, масштаб и ранг не зависят от типа войск", () => {
  expect(arc(300, 0)).toBe(60);
  expect(arc(0, 300)).toBe(-60);
  expect([40, 56, 80, 120].map(detail)).toEqual([
    "far",
    "normal",
    "normal",
    "close",
  ]);
  expect([0, 1, 2, 3, 4, 5, 6, 7].map(rankText)).toEqual([
    undefined,
    "I",
    "II",
    "III",
    "IV",
    "V",
    "VI",
    undefined,
  ]);
  expect(ratio(60, 120)).toBe(0.5);
  const s = initialBattle("line-clash", "local");
  const u = s.units[0],
    initial = u.stats.health;
  u.stats.health = 1;
  expect(badgesFor(s).get(u.id)?.maximum?.health).toBe(initial);
});
it("Геральдика следует за спешиванием, конями и правителем, не изменяя состояние", () => {
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  rules.inclusive = true;
  rules.lineup.ЛПо = "ЛКа";
  const base = initialBattle("line-clash", "mounted");
  const id = base.units.find((u) => u.code === "ЛПо")!.id;
  const s = configure(base, { rules, id: 7, hash: "test" }, undefined, [id]);
  const command = {
    battleId: s.battleId,
    actorId: actor(s),
    revision: s.revision,
    action: { type: "dismount" as const },
  };
  const before = structuredClone(s);
  const badge = badgesFor(s).get(id)!;
  expect(badge.leader).toBe(true);
  expect(badge.rank).toBeUndefined();
  expect(s).toEqual(before);
  const foot = applyCommand(s, command);
  expect(foot).toEqual(applyCommand(before, command));
  const soldier = foot.units.find((u) => u.id === command.actorId)!;
  expect(token(soldier.code)).toContain("spearman_light");
  expect(foot.system?.horses[soldier.cell]).toBe("ЛКа");
  const back = applyCommand(foot, {
    ...command,
    revision: foot.revision,
    action: { type: "remount" },
  });
  expect(token(back.units.find((u) => u.id === soldier.id)!.code)).toContain(
    "cavalry_light",
  );
});
