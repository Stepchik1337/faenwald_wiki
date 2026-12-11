import { z } from "zod";
import type { Issue } from "./types";

const finite = (label: string) =>
  z.number({ error: label + " — введите конечное число." }).finite();
const fraction = (label: string) =>
  finite(label)
    .min(0, label + " — минимум 0%.")
    .max(1, label + " — максимум 100%.");
const nonnegative = (label: string) =>
  finite(label).min(0, label + " — минимум 0.");
const quantity = nonnegative("Количество приказов").int(
  "Количество приказов должно быть целым.",
);

export const economySchema = z.object({
  population: nonnegative("Население"),
  growth: fraction("Прирост населения"),
  productivity: fraction("Производительность P"),
  exploitation: fraction("Эксплуатация E"),
  productivityLimit: fraction("Технологический лимит P"),
  exploitationLimit: fraction("Технологический лимит E"),
  technology: finite("Технологическое развитие T")
    .min(1, "T — минимум 1.")
    .max(2, "T — максимум 2."),
  wealthModifier: finite("Временный модификатор богатства"),
});

export const shareSchema = fraction("Доля сюзерена S");
const ledgerEntry = z.object({
  name: z.string(),
  amount: finite("Сумма в строке"),
});

export const treasurySchema = z.object({
  opening: nonnegative("Казна до хода"),
  basePopulation: finite("Базовое население").positive(
    "Базовое население должно быть больше нуля.",
  ),
  counts: z.object({
    small: quantity,
    medium: quantity,
    large: quantity,
    agents: quantity,
  }),
  agentPrice: finite("Цена агентуры").nullable(),
  receipts: z.array(ledgerEntry),
  expenses: z.array(ledgerEntry),
});

export const reportTreasurySchema = treasurySchema.extend({
  opening: finite("Казна до хода"),
});

export function validationIssues(error: z.ZodError): Issue[] {
  return error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));
}
