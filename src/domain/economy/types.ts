export type EconomyInput = {
  population: number;
  growth: number;
  productivity: number;
  exploitation: number;
  productivityLimit: number;
  exploitationLimit: number;
  technology: number;
  wealthModifier: number;
};
export type VassalInput = EconomyInput & { share: number };
export type Strategy = "productive" | "mixed" | "exploitative";
export type Tier = 1 | 2 | 3 | 4 | 5;
export type LedgerEntry = { name: string; amount: number };
export type Reform = "small" | "medium" | "large";
export type Order = Reform | "agents";
export type TreasuryInput = {
  opening: number;
  basePopulation: number;
  counts: Record<Order, number>;
  agentPrice: number | null;
  receipts: LedgerEntry[];
  expenses: LedgerEntry[];
};
export type StateEconomyInput = {
  domain: EconomyInput;
  vassals: VassalInput;
  treasury: TreasuryInput;
};
export type Issue = { field: string; message: string };
