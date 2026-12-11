import { z } from "zod";

export const reformCategories = {
  small: "Малая реформа",
  medium: "Средняя реформа",
  large: "Глобальная реформа",
} as const;
export const categories = ["small", "medium", "large"] as const;
export const effectUnits = {
  ABSOLUTE: "Абсолютное изменение",
  PERCENT: "Относительное изменение, %",
  POINTS: "Процентные пункты",
  COEFFICIENT: "Изменение коэффициента",
} as const;

const economicFields = {
  population: ["Население", "чел.", "INPUT"],
  growth: ["Прирост населения", "%", "INPUT"],
  productivity: ["Производительность", "%", "INPUT"],
  exploitation: ["Эксплуатация", "%", "INPUT"],
  productivityLimit: ["Предел производительности", "%", "INPUT"],
  exploitationLimit: ["Предел эксплуатации", "%", "INPUT"],
  technology: ["Технологическое развитие", "коэффициент", "INPUT"],
  wealthModifier: ["Модификатор богатства", "коэффициент", "INPUT"],
  tax: ["Налоговые поступления", "денежные единицы", "RESULT"],
  nextPopulation: ["Расчётное население", "чел.", "RESULT"],
  wealth: ["Расчётное богатство", "коэффициент", "RESULT"],
} as const;

export const systemBindings = Object.fromEntries(
  (["domain", "vassals"] as const).flatMap((area) =>
    Object.entries(economicFields).map(([field, [name, unit, kind]]) => [
      `economy.${kind === "INPUT" ? "input" : "result"}.${area}.${field}`,
      {
        name: `${name} · ${area === "domain" ? "домен" : "вассалы"}`,
        unit,
        kind,
      },
    ]),
  ),
) as Record<string, { name: string; unit: string; kind: "INPUT" | "RESULT" }>;

export const scoreSchema = z.number().min(0).max(100);
const magnitude = z.number().min(0);
const rangeSchema = z
  .strictObject({
    enabled: z.boolean(),
    min: magnitude,
    max: magnitude,
  })
  .refine(
    (value) => value.min <= value.max,
    "Минимум эффекта не может превышать максимум.",
  );
const category = z.enum(categories);
const units = z.enum(["ABSOLUTE", "PERCENT", "POINTS", "COEFFICIENT"]);
const direction = z.enum(["INCREASE", "DECREASE"]);
const label = z.string().trim().min(1).max(100);
const position = z.int().min(0).max(9999);
const description = z.string().trim().max(2000);

export const criteriaSchema = z
  .array(
    z.strictObject({
      id: z.uuid(),
      name: label,
      description,
      points: z.int().min(1).max(100),
      position,
      active: z.boolean(),
    }),
  )
  .max(50)
  .refine(
    (items) => new Set(items.map(({ id }) => id)).size === items.length,
    "Критерии должны иметь разные идентификаторы.",
  );

export const settingsCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("metric"),
    id: z.uuid(),
    version: z.int().nonnegative(),
    name: label,
    description,
    group: label,
    units,
    direction,
    position,
    dimension: z.string().trim().max(40),
    binding: z
      .string()
      .refine((key) => Object.hasOwn(systemBindings, key))
      .nullable(),
    active: z.boolean(),
    ranges: z.strictObject({
      small: rangeSchema.nullable(),
      medium: rangeSchema.nullable(),
      large: rangeSchema.nullable(),
    }),
  }),
  z.strictObject({
    action: z.enum(["saveCriteria", "publishCriteria"]),
    version: z.int().positive(),
    criteria: criteriaSchema,
  }),
]);

export const evaluationSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("REJECTED"), category }),
  z.strictObject({
    outcome: z.literal("GRANTED"),
    category,
    metricId: z.uuid(),
    score: scoreSchema,
    metricVersion: z.int().positive(),
    criteriaVersion: z.int().positive(),
  }),
]);

export function calculateEffect(
  score: number,
  min: number,
  max: number,
  direction: "INCREASE" | "DECREASE",
) {
  const magnitude = Math.min(max, Math.max(min, max * (score / 100)));
  return direction === "DECREASE" && magnitude !== 0 ? -magnitude : magnitude;
}

export type Criterion = z.infer<typeof criteriaSchema>[number];
export type Evaluation = z.infer<typeof evaluationSchema>;
export type Range = z.infer<typeof rangeSchema>;
export type Metric = Omit<
  Extract<z.infer<typeof settingsCommand>, { action: "metric" }>,
  "action"
>;
export type Criteria = { version: number; criteria: Criterion[] };
export type ReformResult =
  | {
      outcome: "REJECTED";
      category: keyof typeof reformCategories;
    }
  | {
      outcome: "GRANTED";
      category: keyof typeof reformCategories;
      metricId: string;
      metricName: string;
      binding: string | null;
      units: Metric["units"];
      dimension: string;
      direction: Metric["direction"];
      score: number;
      maxScore: 100;
      min: number;
      max: number;
      effect: number;
      criteriaVersion: number;
      criteria: Criterion[];
      metricVersion: number;
    };

export function effectText(
  value: number,
  units: Metric["units"],
  dimension = "",
  signed = true,
) {
  const suffix =
    units === "PERCENT"
      ? "%"
      : units === "POINTS"
        ? " п. п."
        : dimension
          ? ` ${dimension}`
          : "";
  return (
    new Intl.NumberFormat("ru-RU", {
      maximumFractionDigits: 8,
      signDisplay: signed ? "exceptZero" : "auto",
    }).format(value) + suffix
  );
}
