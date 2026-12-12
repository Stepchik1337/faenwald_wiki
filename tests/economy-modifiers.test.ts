import { expect, test } from "vitest";
import { INITIAL_ECONOMY } from "@/domain/economy/constants";
import { combineValue, type Modifier } from "@/domain/economy/modifiers";
import {
  previewModifiedReport,
  previewReport,
  reportOutcome,
} from "@/domain/game-reports";

const effect: Modifier = {
  id: "growth",
  version: 1,
  metricId: "metric",
  metric: "Прирост",
  name: "Реформа",
  source: "MANUAL",
  verdictId: null,
  verdictRevision: null,
  signed: 0.5,
  units: "POINTS",
  dimension: "",
  rule: {
    metricId: "metric",
    version: 1,
    turn: 1,
    enabled: true,
    target: "domain",
    field: "growth",
    operation: "POINTS",
    units: "POINTS",
    dimension: "",
    min: null,
    max: null,
  },
};

test("uses each mathematical operation in its own units", () => {
  expect(combineValue(10, [2, -1], "ABSOLUTE")).toBe(11);
  expect(combineValue(1, [0.2], "COEFFICIENT")).toBe(1.2);
  expect(combineValue(0.03, [0.8, -0.3], "POINTS")).toBeCloseTo(0.035);
  expect(combineValue(1000, [-10], "ADD_PERCENT")).toBe(900);
  expect(combineValue(1000, [-10, -10], "ADD_PERCENT")).toBe(800);
  expect(combineValue(1000, [-10, -10], "MULTIPLY_PERCENT")).toBe(810);
});

test("keeps the approved baseline and quarantines unbound effects", () => {
  const plain = previewReport(INITIAL_ECONOMY);
  expect(plain.totals?.income).toBeCloseTo(5179.208078444268, 11);
  const forecast = previewModifiedReport(INITIAL_ECONOMY, {
    turn: 1,
    revision: "rev",
    effects: [{ ...effect, rule: null }],
  });
  expect(forecast.result).toEqual(plain);
  expect(forecast.impact.disconnected).toHaveLength(1);
});

test("applies permanent growth to the base each turn and carries only the realized result", () => {
  const ctx = { turn: 1, revision: "rev", effects: [effect] };
  const first = previewModifiedReport(INITIAL_ECONOMY, ctx);
  expect(first.impact.effective.domain.growth).toBeCloseTo(0.035);
  expect(first.result.domain.nextPopulation).toBe(15525);
  const final = reportOutcome(INITIAL_ECONOMY, first.result)!;
  expect(final.domain.growth).toBe(0.03);
  const second = previewModifiedReport(final, { ...ctx, turn: 2 });
  expect(second.impact.effective.domain.growth).toBeCloseTo(0.035);
  expect(second.result.domain.nextPopulation).toBe(16068);
});

test("blocks conflicting combinations, configured bounds and existing P/E constraints", () => {
  const alternate: Modifier = {
    ...effect,
    id: "second",
    units: "PERCENT",
    rule: {
      ...effect.rule!,
      units: "PERCENT",
      operation: "ADD_PERCENT",
    },
  };
  const conflict = previewModifiedReport(INITIAL_ECONOMY, {
    turn: 1,
    revision: "rev",
    effects: [effect, alternate],
  });
  expect(conflict.result.totals).toBeNull();
  expect(conflict.impact.issues[0]?.message).toContain("несовместимые");
  const bounded = previewModifiedReport(INITIAL_ECONOMY, {
    turn: 1,
    revision: "rev",
    effects: [{ ...effect, rule: { ...effect.rule!, max: 0.033 } }],
  });
  expect(bounded.result.totals).toBeNull();
  expect(bounded.impact.issues[0]?.message).toContain("пределы");
  const limits = previewModifiedReport(INITIAL_ECONOMY, {
    turn: 1,
    revision: "rev",
    effects: [
      {
        ...effect,
        signed: 75,
        rule: { ...effect.rule!, field: "productivity" },
      },
    ],
  });
  expect(limits.impact.issues).toEqual([]);
  expect(limits.result.totals).toBeNull();
});
