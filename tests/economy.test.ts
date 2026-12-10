import { describe, expect, it } from "vitest";
import {
  calculateEconomy,
  calculateState,
  cap,
  excelRound,
  socialOrder,
} from "@/domain/economy/calculate";
import {
  EXCEL_TOLERANCE,
  INITIAL_ECONOMY,
  SOCIAL_ORDERS,
  TWO_THIRDS,
} from "@/domain/economy/constants";

const unrestricted = {
  ...INITIAL_ECONOMY.domain,
  productivityLimit: 1,
  exploitationLimit: 1,
};

describe("FAENWALD workbook", () => {
  it("reproduces the overview and both economies at full precision", () => {
    const state = calculateState(INITIAL_ECONOMY);
    expect(state.population).toBe(60000);
    expect(state.effective).toBe(19500);
    expect(state.domain.nextPopulation).toBe(15450);
    expect(state.vassals.nextPopulation).toBe(46350);
    expect(state.domain.result?.tax).toBeCloseTo(4122.981049691398, 11);
    expect(state.vassals.result?.tax).toBeCloseTo(1056.2270287528697, 11);
    expect(state.totals?.income).toBeCloseTo(5179.208078444268, 11);
    expect(state.totals?.closing).toBeCloseTo(5179.208078444268, 11);
    expect(state.domain.result?.order).toMatchObject({
      strategy: "exploitative",
      tier: 2,
    });
    expect(state.vassals.result?.order).toMatchObject({
      strategy: "mixed",
      tier: 1,
    });
    expect(SOCIAL_ORDERS.exploitative[1].title).toBe("Прикрепление к земле");
    expect(SOCIAL_ORDERS.mixed[0].title).toBe("Уставные повинности");
  });

  it("scales all three reforms and keeps agency unpriced by default", () => {
    const state = calculateState({
      ...INITIAL_ECONOMY,
      domain: { ...INITIAL_ECONOMY.domain, population: 34500 },
    });
    expect(state.effective).toBe(39000);
    expect(state.orders.map(({ price }) => price)).toEqual([
      4500,
      9000,
      18000,
      null,
    ]);
  });

  it("uses the Excel rounding rule and taxes current population", () => {
    expect(excelRound(2.5)).toBe(3);
    expect(excelRound(-2.5)).toBe(-3);
    expect(excelRound(0.49999999999999994)).toBe(0);
    const input = { ...unrestricted, population: 25, growth: 0.1 };
    const result = calculateEconomy(input);
    expect(result.nextPopulation).toBe(28);
    expect(result.result?.tax).toBe(25 * result.result!.yieldRate);
  });

  it("keeps all 15 suggested effects outside the calculations", () => {
    expect(Object.values(SOCIAL_ORDERS).flat()).toHaveLength(15);
    const state = calculateState({
      ...INITIAL_ECONOMY,
      domain: { ...unrestricted, productivity: 1, exploitation: 0 },
    });
    expect(state.domain.result?.order.tier).toBe(5);
    expect(state.orders[0].price).toBe(2250);
    expect(state.domain.result?.tax).toBe(15000 * 0.2 * 1.2);
  });
});

describe("economic limits and tiers", () => {
  it.each([
    [0, 1],
    [0.349999999, 1],
    [0.35, 2],
    [0.549999999, 2],
    [0.55, 3],
    [0.749999999, 3],
    [0.75, 4],
    [0.99, 4],
    [1, 5],
  ] as const)("assigns the expected tier at %s", (p, tier) => {
    expect(socialOrder(p, 0).tier).toBe(tier);
    expect(socialOrder(0, p).tier).toBe(tier);
  });

  it("handles both decimal strategy boundaries without rebalancing nearby cases", () => {
    expect(socialOrder(0.6, 0.4)).toMatchObject({
      strategy: "productive",
      tier: 2,
    });
    expect(socialOrder(0.4, 0.6)).toMatchObject({
      strategy: "exploitative",
      tier: 2,
    });
    expect(socialOrder(0.6 - 1e-9, 0.4).strategy).toBe("mixed");
    expect(socialOrder(0, 0)).toEqual({ strategy: "mixed", index: 0, tier: 1 });
    expect(socialOrder(0.5, 0.5)).toEqual({
      strategy: "mixed",
      index: 0.75,
      tier: 4,
    });
  });

  it("allows exact two thirds and blocks the rounded 66.7% pair", () => {
    expect(
      calculateEconomy({
        ...unrestricted,
        productivity: TWO_THIRDS,
        exploitation: TWO_THIRDS,
      }).result?.order,
    ).toMatchObject({ strategy: "mixed", tier: 5 });
    expect(
      calculateEconomy({
        ...unrestricted,
        productivity: 0.667,
        exploitation: 0.667,
      }).result,
    ).toBeNull();
    expect(
      socialOrder(
        TWO_THIRDS - EXCEL_TOLERANCE / 2,
        TWO_THIRDS - EXCEL_TOLERANCE / 2,
      ).tier,
    ).toBe(5);
    expect(socialOrder(TWO_THIRDS - 2 * EXCEL_TOLERANCE, TWO_THIRDS).tier).toBe(
      4,
    );
  });

  it("applies the piecewise cap, independent technology and Excel tolerance", () => {
    expect(cap(0.4)).toBe(0.8);
    expect(cap(0.875)).toBe(0.25);
    expect(cap(1)).toBe(0);
    const input = {
      ...unrestricted,
      productivityLimit: 0.4,
      exploitationLimit: 0.8,
    };
    const within = calculateEconomy({
      ...input,
      productivity: 0.4 + EXCEL_TOLERANCE / 2,
    });
    expect(within.pMax).toBe(0.4);
    expect(within.eMax).toBeCloseTo(0.8 - EXCEL_TOLERANCE / 4, 15);
    expect(within.result).not.toBeNull();
    expect(
      calculateEconomy({ ...input, productivity: 0.4 + EXCEL_TOLERANCE * 2 })
        .result,
    ).toBeNull();
    expect(
      calculateEconomy({
        ...unrestricted,
        productivity: 0.95,
        exploitation: 0.4,
      }).issues.map((i) => i.field),
    ).toContain("combination");
  });

  it.each([
    { growth: -0.01 },
    { growth: 1.01 },
    { technology: 0.99 },
    { technology: 2.01 },
    { productivityLimit: 1.01 },
    { exploitationLimit: -1 },
    { population: -1 },
    { productivity: NaN },
    { exploitation: Infinity },
  ])("rejects out-of-range values %o", (patch) => {
    expect(calculateEconomy({ ...unrestricted, ...patch }).result).toBeNull();
  });

  it("rejects negative wealth and accepts zero wealth with zero tax", () => {
    const input = {
      ...unrestricted,
      productivity: 0,
      exploitation: 0,
      wealthModifier: -1,
    };
    expect(calculateEconomy(input).result?.tax).toBe(0);
    expect(
      calculateEconomy({ ...input, wealthModifier: -1.01 }).result,
    ).toBeNull();
    expect(calculateEconomy(input, -0.1).result).toBeNull();
    expect(calculateEconomy(input, 1.1).result).toBeNull();
  });
});

describe("orders and treasury validation", () => {
  it.each([null, 0, -1, NaN])(
    "blocks selected agency with price %s",
    (agentPrice) => {
      const input = structuredClone(INITIAL_ECONOMY);
      input.treasury.agentPrice = agentPrice;
      input.treasury.counts.agents = 1;
      expect(calculateState(input).totals).toBeNull();
    },
  );

  it("blocks any invalid reform instead of ignoring its expense", () => {
    const input = structuredClone(INITIAL_ECONOMY);
    input.domain.population = input.vassals.population = 0;
    expect(calculateState(input).totals?.closing).toBe(0);
    input.treasury.counts.small = 1;
    expect(calculateState(input).orders[0].total).toBeNull();
    expect(calculateState(input).totals).toBeNull();
    input.treasury.counts.small = 0;
    input.treasury.basePopulation = 0;
    expect(calculateState(input).totals).toBeNull();
  });

  it.each([-1, 1.5, NaN])(
    "requires a whole nonnegative order count (%s)",
    (count) => {
      const input = structuredClone(INITIAL_ECONOMY);
      input.treasury.counts.medium = count;
      expect(calculateState(input).totals).toBeNull();
    },
  );

  it("sums dynamic ledgers and permits a negative final treasury", () => {
    const input = structuredClone(INITIAL_ECONOMY);
    input.treasury.receipts = [
      { name: "Пошлина", amount: 0.125 },
      { name: "Дар", amount: 10 },
    ];
    input.treasury.expenses = [{ name: "Содержание", amount: 7000.875 }];
    input.treasury.agentPrice = 83.75;
    input.treasury.counts.agents = 2;
    input.treasury.counts.small = 1;
    input.treasury.opening = 100;
    const state = calculateState(input);
    expect(state.ordersTotal).toBe(2417.5);
    expect(state.totals?.expenses).toBe(9418.375);
    expect(state.totals?.income).toBeCloseTo(5189.333078444268, 11);
    expect(state.totals?.closing).toBeCloseTo(-4129.041921555732, 11);
  });
});
