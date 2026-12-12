import { applyModifiers, type ModifierContext } from "./economy/modifiers";
import { z } from "zod";
import { calculateState } from "./economy/calculate";
import type { StateEconomyInput } from "./economy/types";

const editableNumber = z
  .union([z.number(), z.null()])
  .transform((value) => value ?? NaN);
const economy = z.strictObject({
  population: editableNumber,
  growth: editableNumber,
  productivity: editableNumber,
  exploitation: editableNumber,
  productivityLimit: editableNumber,
  exploitationLimit: editableNumber,
  technology: editableNumber,
  wealthModifier: editableNumber,
});
const ledger = z
  .array(z.strictObject({ name: z.string().max(200), amount: editableNumber }))
  .max(250);
export const reportInput = z.strictObject({
  domain: economy,
  vassals: economy.extend({ share: editableNumber }),
  treasury: z.strictObject({
    opening: editableNumber,
    basePopulation: editableNumber,
    agentPrice: z.number().nullable(),
    counts: z.strictObject({
      small: editableNumber,
      medium: editableNumber,
      large: editableNumber,
      agents: editableNumber,
    }),
    receipts: ledger,
    expenses: ledger,
  }),
});

export function withReportBaseline(
  input: StateEconomyInput,
  baseline: StateEconomyInput,
): StateEconomyInput {
  return {
    domain: { ...input.domain, population: baseline.domain.population },
    vassals: { ...input.vassals, population: baseline.vassals.population },
    treasury: { ...input.treasury, opening: baseline.treasury.opening },
  };
}

export function previewReport(input: StateEconomyInput) {
  const result = calculateState(input, true);
  const financialIssues = (["receipts", "expenses"] as const).flatMap((key) =>
    input.treasury[key].flatMap((entry, index) =>
      entry.name.trim() && Number.isFinite(entry.amount)
        ? []
        : [
            {
              field: `${key}.${index}`,
              message: `Укажите название и сумму в строке ${index + 1} (${key === "receipts" ? "поступления" : "расходы"}).`,
            },
          ],
    ),
  );
  if (
    result.totals &&
    !Number.isFinite(
      result.domain.nextPopulation + result.vassals.nextPopulation,
    )
  ) {
    financialIssues.push({
      field: "population",
      message: "Итоговое население превышает точность расчёта.",
    });
  }
  return {
    ...result,
    issues: [...result.issues, ...financialIssues],
    totals: financialIssues.length ? null : result.totals,
  };
}

export function previewModifiedReport(
  input: StateEconomyInput,
  context: ModifierContext,
) {
  const impact = applyModifiers(input, context);
  const baseline = previewReport(input);
  const actual = impact.changes.length
    ? previewReport(impact.effective)
    : baseline;
  return {
    result: {
      ...actual,
      issues: [...actual.issues, ...impact.issues],
      totals: impact.issues.length ? null : actual.totals,
    },
    impact,
    baselineTotals: baseline.totals,
  };
}

export function reportOutcome(
  input: StateEconomyInput,
  result: ReturnType<typeof previewReport>,
): StateEconomyInput | null {
  if (!result.totals || !result.domain.result || !result.vassals.result)
    return null;
  return {
    domain: {
      ...input.domain,
      population: result.domain.nextPopulation,
      wealthModifier: 0,
    },
    vassals: {
      ...input.vassals,
      population: result.vassals.nextPopulation,
      wealthModifier: 0,
    },
    treasury: {
      ...input.treasury,
      opening: result.totals.closing,
      counts: { small: 0, medium: 0, large: 0, agents: 0 },
      receipts: [],
      expenses: [],
    },
  };
}
