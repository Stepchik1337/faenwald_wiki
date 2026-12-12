import { z } from "zod";
import type { EconomyInput, StateEconomyInput } from "./types";
import type { Metric } from "../reforms";

const inputs = {
  growth: ["Прирост населения", "доля", 0, 1],
  productivity: ["Производительность", "доля", 0, 1],
  exploitation: ["Эксплуатация", "доля", 0, 1],
  technology: ["Технологическое развитие", "коэффициент", 1, 2],
  wealthModifier: ["Добавка к богатству", "ед. богатства", -Infinity, Infinity],
} as const satisfies Partial<
  Record<keyof EconomyInput, readonly [string, string, number, number]>
>;

const fields = [
  "growth",
  "productivity",
  "exploitation",
  "technology",
  "wealthModifier",
] as const;
export type Field = (typeof fields)[number];
export const targets = ["domain", "vassals"] as const;
export const effectOperations = {
  ABSOLUTE: "Сложение абсолютных величин",
  POINTS: "Сложение процентных пунктов",
  COEFFICIENT: "Сложение поправок к коэффициенту",
  ADD_PERCENT: "Сложение относительных процентов",
  MULTIPLY_PERCENT: "Перемножение относительных поправок",
} as const;
export type Operation = keyof typeof effectOperations;
export const bindings = fields.map((field) => ({
  field,
  label: inputs[field][0],
  unit: inputs[field][1],
}));
export function compatibleOperations(
  field: Field,
  units: Metric["units"],
): Operation[] {
  if (units === "PERCENT") return ["ADD_PERCENT", "MULTIPLY_PERCENT"];
  if (units === "COEFFICIENT" && field === "technology") return ["COEFFICIENT"];
  if (units === "ABSOLUTE" && field === "wealthModifier") return ["ABSOLUTE"];
  if (units === "POINTS" && inputs[field][1] === "доля") return ["POINTS"];
  return [];
}

export const ruleInput = z.strictObject({
  metricId: z.uuid(),
  expectedVersion: z.int().nonnegative(),
  enabled: z.boolean(),
  target: z.enum(targets),
  field: z.enum(fields),
  operation: z.enum([
    "ABSOLUTE",
    "POINTS",
    "COEFFICIENT",
    "ADD_PERCENT",
    "MULTIPLY_PERCENT",
  ]),
  min: z.number().nullable(),
  max: z.number().nullable(),
});

export type Rule = Omit<z.infer<typeof ruleInput>, "expectedVersion"> & {
  version: number;
  turn: number;
  units: Metric["units"];
  dimension: string;
};
export type Modifier = {
  id: string;
  version: number;
  metricId: string;
  metric: string;
  units: Metric["units"];
  dimension: string;
  signed: number;
  name: string | null;
  source: "REFORM" | "MANUAL" | null;
  verdictId: string | null;
  verdictRevision: number | null;
  rule: Rule | null;
};
export type ModifierContext = {
  turn: number;
  revision: string | null;
  effects: Modifier[];
};
export const emptyModifiers: ModifierContext = {
  turn: 0,
  revision: null,
  effects: [],
};

export function configuredBounds(
  field: Field,
  min: number | null,
  max: number | null,
) {
  const [, , floor, ceiling] = inputs[field];
  return {
    low: Math.max(floor, min ?? floor),
    high: Math.min(ceiling, max ?? ceiling),
    valid:
      (min === null || min >= floor) &&
      (max === null || max <= ceiling) &&
      Math.max(floor, min ?? floor) <= Math.min(ceiling, max ?? ceiling),
  };
}

export function combineValue(
  base: number,
  values: number[],
  operation: Operation,
) {
  const sum = values.reduce((total, value) => total + value, 0);
  switch (operation) {
    case "ABSOLUTE":
    case "COEFFICIENT":
      return base + sum;
    case "POINTS":
      return base + sum / 100;
    case "ADD_PERCENT":
      return base * (1 + sum / 100);
    case "MULTIPLY_PERCENT":
      return (
        base * values.reduce((factor, value) => factor * (1 + value / 100), 1)
      );
  }
}

export function applyModifiers(
  input: StateEconomyInput,
  context: ModifierContext,
) {
  const effective = {
    ...input,
    domain: { ...input.domain },
    vassals: { ...input.vassals },
  };
  const issues: { field: string; message: string }[] = [];
  const groups = new Map<string, { rule: Rule; effects: Modifier[] }>();
  const disconnected: Modifier[] = [];
  for (const effect of context.effects) {
    const rule = effect.rule;
    if (!rule?.enabled) {
      disconnected.push(effect);
      continue;
    }
    const key = rule.target + "." + rule.field;
    const group = groups.get(key);
    if (group) group.effects.push(effect);
    else groups.set(key, { rule, effects: [effect] });
  }
  const changes = [];
  for (const [fieldKey, { rule, effects }] of groups) {
    const { field, target, operation } = rule;
    const [label, unit] = inputs[field];
    const base = input[target][field];
    let actual: number | null = null;
    if (
      effects.some(
        (effect) =>
          effect.rule!.operation !== operation ||
          effect.units !== effect.rule!.units ||
          effect.dimension !== effect.rule!.dimension ||
          ((operation === "ABSOLUTE" || operation === "COEFFICIENT") &&
            effect.dimension !== rule.dimension) ||
          !compatibleOperations(field, effect.units).includes(operation),
      )
    ) {
      issues.push({
        field: fieldKey,
        message:
          label +
          " · несовместимые операции или единицы. Проверьте правила применения.",
      });
    } else {
      const proposed = combineValue(
        base,
        effects.map((effect) => effect.signed),
        operation,
      );
      if (
        !Number.isFinite(proposed) ||
        effects.some((effect) => {
          const { low, high, valid } = configuredBounds(
            field,
            effect.rule!.min,
            effect.rule!.max,
          );
          return !valid || proposed < low || proposed > high;
        })
      ) {
        issues.push({
          field: fieldKey,
          message: label + " · итог выходит за допустимые пределы.",
        });
      } else {
        actual = proposed;
        effective[target][field] = actual;
      }
    }
    changes.push({
      field,
      target,
      label,
      unit,
      base,
      actual,
      effects,
      operation,
    });
  }
  return { effective, issues, changes, disconnected, turn: context.turn };
}
