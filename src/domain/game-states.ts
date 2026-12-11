import { z } from "zod";
import {
  economySchema,
  shareSchema,
  treasurySchema,
} from "@/domain/economy/validation";
import { INITIAL_ECONOMY } from "@/domain/economy/constants";
import type { StateEconomyInput } from "@/domain/economy/types";

const title = (max: number) =>
  z.string().trim().min(1, "Заполните поле.").max(max);
export const stateDetails = z.strictObject({
  name: title(120),
  shortName: title(48),
  government: title(100),
  ruler: title(100),
  capital: title(100),
  description: z.string().trim().max(1500),
});
export type StateDetails = z.infer<typeof stateDetails>;
export const stateStatuses = ["DRAFT", "ACTIVE", "ARCHIVED"] as const;
export type StateStatus = (typeof stateStatuses)[number];
export const stateStatusNames: Record<StateStatus, string> = {
  DRAFT: "Черновик",
  ACTIVE: "Действующее",
  ARCHIVED: "В архиве",
};
export const modelVersion = 2;
const ledger = z
  .array(
    z.strictObject({
      name: z.string().trim().max(200),
      amount: z.number().finite(),
    }),
  )
  .max(250);
export const stateEconomySchema = z.strictObject({
  domain: economySchema.strict(),
  vassals: economySchema.extend({ share: shareSchema }).strict(),
  treasury: treasurySchema
    .extend({ receipts: ledger, expenses: ledger })
    .strict(),
});
export function newStateEconomy(): StateEconomyInput {
  const empty = {
    population: 0,
    growth: 0,
    productivity: 0,
    exploitation: 0,
    productivityLimit: 0,
    exploitationLimit: 0,
    technology: 1,
    wealthModifier: 0,
  };
  return {
    domain: { ...empty },
    vassals: { ...empty, share: 0 },
    treasury: structuredClone(INITIAL_ECONOMY.treasury),
  };
}
