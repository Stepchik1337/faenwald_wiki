import { it, expect } from "vitest";
import {
  compareTrials,
  csv,
  readTrials,
  type Trial,
} from "@/domain/battle-trials";
import { defaults, resolve } from "@/domain/battle-rules";
it("Серия сравнивает редакции через resolve, ограничивает объём и экранирует CSV", () => {
  const [a, b] = defaults.troops;
  const trial: Trial = {
    a: a.id,
    b: b.id,
    c: {
      count: 100,
      health: 90,
      mode: "melee",
      face: "front",
      run: 0,
      cover: 0,
      origin: "plain",
      target: "plain",
    },
    rank: 0,
    victim: { count: 100, health: 90, morale: 80 },
  };
  const file = (n: number) =>
    JSON.stringify({ format: "fw-lab-1", list: Array(n).fill(trial) });
  expect(() => readTrials(file(25))).toThrow();
  const rows = compareTrials(readTrials(file(24)), defaults, defaults);
  expect(rows).toHaveLength(48);
  expect(rows[0].урон).toBe(resolve(defaults, { ...trial.c, a, b }).health);
  rows[0].цель = '=1+"1"';
  expect(csv(rows)).toContain("'=1+" + '""1""');
});
