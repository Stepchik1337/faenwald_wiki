import { EXCEL_TOLERANCE, REFORMS, TWO_THIRDS } from "./constants";
import type {
  EconomyInput,
  Issue,
  Reform,
  StateEconomyInput,
  Strategy,
  Tier,
} from "./types";
import {
  economySchema,
  shareSchema,
  treasurySchema,
  reportTreasurySchema,
  validationIssues,
} from "./validation";

export function cap(x: number) {
  return x <= TWO_THIRDS ? 1 - x / 2 : Math.max(0, 2 * (1 - x));
}

export function excelRound(value: number) {
  const magnitude = Math.abs(value);
  const integer = Math.floor(magnitude);
  return Math.sign(value) * (integer + Number(magnitude - integer >= 0.5));
}

// Allow a single-scale floating-point rounding error in decimal comparisons.
function below(value: number, threshold: number) {
  return (
    threshold - value >
    Number.EPSILON * Math.max(Math.abs(value), Math.abs(threshold))
  );
}

export function socialOrder(
  p: number,
  e: number,
): { strategy: Strategy; tier: Tier; index: number } {
  const strategy =
    p === 0 && e === 0
      ? "mixed"
      : !below(p, 1.5 * e)
        ? "productive"
        : !below(e, 1.5 * p)
          ? "exploitative"
          : "mixed";
  const index =
    strategy === "productive"
      ? Math.max(0, p - 0.5 * e)
      : strategy === "exploitative"
        ? Math.max(0, e - 0.5 * p)
        : Math.min(1, 1.5 * Math.min(p, e));
  const top =
    strategy === "productive"
      ? p >= 1 - EXCEL_TOLERANCE && e <= EXCEL_TOLERANCE
      : strategy === "exploitative"
        ? e >= 1 - EXCEL_TOLERANCE && p <= EXCEL_TOLERANCE
        : Math.abs(p - TWO_THIRDS) < EXCEL_TOLERANCE &&
          Math.abs(e - TWO_THIRDS) < EXCEL_TOLERANCE;
  const tier = top
    ? 5
    : below(index, 0.35)
      ? 1
      : below(index, 0.55)
        ? 2
        : below(index, 0.75)
          ? 3
          : 4;
  return { strategy, tier, index };
}

export function calculateEconomy(input: EconomyInput, share = 1) {
  const parsed = economySchema.safeParse(input);
  const checkedShare = shareSchema.safeParse(share);
  const issues = parsed.success ? [] : validationIssues(parsed.error);
  if (!checkedShare.success)
    issues.push({
      field: "share",
      message: checkedShare.error.issues[0].message,
    });

  const {
    population,
    growth,
    productivity: p,
    exploitation: e,
    technology: t,
    wealthModifier,
  } = input;
  const pCap = cap(e),
    eCap = cap(p);
  const pMax = Math.min(input.productivityLimit, pCap),
    eMax = Math.min(input.exploitationLimit, eCap);
  const nextPopulation = excelRound(population * (1 + growth));
  const wealthBase = (t - 0.5 * e) * (1 + 0.2 * p + 1.9 * p * (t - 1) ** 1.16);
  const wealth = wealthBase + wealthModifier;
  const rate = 0.2 + 0.5 * e ** 1.35;
  const mix = 1 - (0.6 + 0.4 * (t - 1)) * p * e;
  const yieldRate = rate * wealth * mix;
  const tax = population * yieldRate * share;

  if (p > pMax + EXCEL_TOLERANCE)
    issues.push({
      field: "productivity",
      message: `P превышает допустимый предел (${limitReason(input.productivityLimit, pCap)}).`,
    });
  if (e > eMax + EXCEL_TOLERANCE)
    issues.push({
      field: "exploitation",
      message: `E превышает допустимый предел (${limitReason(input.exploitationLimit, eCap)}).`,
    });
  if (Math.max(p, e) + 0.5 * Math.min(p, e) > 1 + EXCEL_TOLERANCE)
    issues.push({
      field: "combination",
      message:
        "Сочетание превышает общий предел max(P, E) + 0,5 × min(P, E) ≤ 1.",
    });
  if (wealth < 0)
    issues.push({
      field: "wealthModifier",
      message: "Итоговое богатство K меньше нуля.",
    });
  if (
    issues.length === 0 &&
    ![nextPopulation, wealth, yieldRate, tax].every(Number.isFinite)
  )
    issues.push({
      field: "economy",
      message: "Значения превышают числовую точность расчёта.",
    });

  return {
    issues,
    pCap,
    eCap,
    pMax,
    eMax,
    nextPopulation,
    result: issues.length
      ? null
      : {
          wealthBase,
          wealth,
          rate,
          mix,
          yieldRate,
          tax,
          order: socialOrder(p, e),
        },
  };
}

export function limitReason(technologyLimit: number, mutualLimit: number) {
  if (technologyLimit === mutualLimit)
    return "технологический и взаимный пределы совпадают";
  return technologyLimit < mutualLimit
    ? "ограничивает технология"
    : "ограничивает вторая шкала";
}

export function calculateState(
  input: StateEconomyInput,
  openingDeficit = false,
) {
  const domain = calculateEconomy(input.domain);
  const vassals = calculateEconomy(input.vassals, input.vassals.share);
  const treasury = input.treasury;
  const parsed = (
    openingDeficit ? reportTreasurySchema : treasurySchema
  ).safeParse(treasury);
  const issues = parsed.success ? [] : validationIssues(parsed.error);
  const population = input.domain.population + input.vassals.population;
  const effective =
    input.domain.population + input.vassals.population * input.vassals.share;
  const reforms = (Object.keys(REFORMS) as Reform[]).map((id) => ({
    id,
    ...REFORMS[id],
    price: (REFORMS[id].basePrice * effective) / treasury.basePopulation,
  }));
  const orders = [
    ...reforms,
    {
      id: "agents" as const,
      title: "Агентура",
      basePrice: treasury.agentPrice,
      price: treasury.agentPrice,
    },
  ].map((order) => {
    const count = treasury.counts[order.id];
    const validPrice =
      order.price !== null && Number.isFinite(order.price) && order.price > 0;
    if (Number.isInteger(count) && count > 0 && !validPrice)
      issues.push({
        field: `price.${order.id}`,
        message: `${order.title}: при ненулевом количестве нужна положительная стоимость.`,
      });
    const total =
      count === 0
        ? 0
        : validPrice && Number.isInteger(count) && count > 0
          ? order.price! * count
          : null;
    return {
      ...order,
      count,
      total: total !== null && Number.isFinite(total) ? total : null,
    };
  });
  const sum = (entries: { amount: number }[]) =>
    entries.reduce((total, entry) => total + entry.amount, 0);
  const receipts = sum(treasury.receipts),
    miscellaneous = sum(treasury.expenses);
  const ordersTotal = orders.every((order) => order.total !== null)
    ? orders.reduce((total, order) => total + (order.total ?? 0), 0)
    : null;
  if (ordersTotal === null && issues.length === 0)
    issues.push({
      field: "orders",
      message: "Расходы на приказы превышают числовую точность расчёта.",
    });

  const totals =
    domain.result &&
    vassals.result &&
    issues.length === 0 &&
    ordersTotal !== null
      ? treasuryTotals(
          domain.result.tax,
          vassals.result.tax,
          receipts,
          miscellaneous,
          ordersTotal,
          treasury.opening,
        )
      : null;
  if (
    totals &&
    ![population, effective, ...Object.values(totals)].every(Number.isFinite)
  )
    issues.push({
      field: "totals",
      message: "Суммы превышают числовую точность расчёта.",
    });
  return {
    domain,
    vassals,
    issues,
    population,
    effective,
    orders,
    receipts,
    miscellaneous,
    ordersTotal,
    totals: issues.length ? null : totals,
  };
}

function treasuryTotals(
  domainTax: number,
  vassalTax: number,
  receipts: number,
  miscellaneous: number,
  orders: number,
  opening: number,
) {
  const income = domainTax + vassalTax + receipts;
  const expenses = orders + miscellaneous;
  const net = income - orders - miscellaneous;
  return { income, expenses, net, closing: opening + net };
}

export type EconomyResult = ReturnType<typeof calculateEconomy>;
export type StateResult = ReturnType<typeof calculateState>;
