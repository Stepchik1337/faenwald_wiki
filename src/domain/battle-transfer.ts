import { z } from "zod";
import {
  snapshot,
  type BattleInput,
  type BattleOutcome,
  type Decision,
} from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/transfer";
import { budgets } from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";

const id = z
  .string()
  .min(1)
  .max(256)
  .refine((v) => v.trim().length > 0);
const version = z.literal(1),
  integer = z.int().nonnegative(),
  positive = z.int().positive();
const side = z.enum(["red", "blue"]);
const edition = z
  .strictObject({
    id: positive,
    hash: id,
    algorithm: z.union([z.literal(2), z.literal(3)]),
  })
  .nullable();
const cell = z
  .string()
  .max(12)
  .regex(/^(0|-?[1-9]\d*),(0|-?[1-9]\d*)$/);
const army = z.strictObject({
  version,
  side,
  source: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("training"),
      budget: integer.refine((n) => budgets.some((b) => b.gold === n)),
    }),
    z.strictObject({ kind: z.literal("scenario"), id, version: positive }),
    z.strictObject({ kind: z.literal("template"), id }),
    z.strictObject({
      kind: z.literal("strategic"),
      armyId: id,
      stateId: id,
      commanderId: id.nullable(),
      revision: integer,
    }),
  ]),
  formations: z
    .array(
      z.strictObject({
        id,
        troopId: id,
        rank: positive.nullable(),
        soldiers: positive.nullable(),
        recruitedFrom: id.nullable(),
        cell,
        facing: integer.multipleOf(60).max(300),
      }),
    )
    .min(1),
});
const input = z.strictObject({
  version,
  id,
  context: z.enum(["training", "campaign"]),
  fieldVersion: id,
  edition,
  red: army,
  blue: army,
});
const result = z.strictObject({
  version,
  battleId: id,
  revision: integer,
  round: positive,
  scenario: id,
  rules: edition,
  status: z.enum(["resolved", "ongoing", "closed"]),
  reason: id.nullable(),
  units: z.array(
    z.strictObject({
      id,
      side,
      cell,
      stats: z.strictObject({
        health: z.number(),
        morale: z.number(),
        attack: z.number(),
      }),
    }),
  ),
});
export function readBattleInput(value: unknown): BattleInput {
  const data = input.parse(value);
  if (
    data.blue.source.kind === "strategic" &&
    data.red.source.kind === "strategic" &&
    data.blue.source.armyId === data.red.source.armyId
  )
    throw Error("Армия указана дважды");
  return snapshot(data);
}
export function readBattleOutcome(
  value: unknown,
  source: BattleInput,
): BattleOutcome {
  const data = result.parse(value),
    start = readBattleInput(source);
  const known = new Map(
    [start.red, start.blue].flatMap((a) =>
      a.formations.map((f) => [f.id, a.side] as const),
    ),
  );
  if (
    data.battleId !== start.id ||
    JSON.stringify(data.rules) !== JSON.stringify(start.edition) ||
    (data.status === "resolved") !== (data.reason !== null) ||
    data.units.some((u) => known.get(u.id) !== u.side || !known.delete(u.id))
  )
    throw Error("Несовместимый итог");
  return data;
}
// No persistence. The eventual server must verify the authoritative replay and reserve this key atomically.
export function readDecision(value: unknown, source: BattleInput) {
  const data = z
    .strictObject({
      version,
      judgeId: id,
      decidedAt: z.iso.datetime({ offset: true }),
      result,
      formations: z.array(
        z.strictObject({
          id,
          losses: integer,
          prisoners: integer,
          returned: integer,
        }),
      ),
    })
    .parse(value);
  const final = readBattleOutcome(data.result, source);
  const ids = new Set(
    [...source.red.formations, ...source.blue.formations].map((f) => f.id),
  );
  if (
    source.context !== "campaign" ||
    final.status !== "resolved" ||
    data.formations.some((f) => !ids.delete(f.id)) ||
    ids.size
  )
    throw Error("Решение неприменимо");
  const decision: Decision = {
    ...data,
    result: { ...final, status: "resolved" },
  };
  return { decision, key: "battle:v1:" + source.id };
}
