import { z } from "zod";

export const effectStatuses = {
  PENDING: "Ожидает настройки",
  PLANNED: "Запланирован",
  ACTIVE: "Активен",
  EXPIRED: "Истёк",
  REVOKED: "Отменён",
} as const;
export type EffectStatus = keyof typeof effectStatuses;
export const sourceNames = {
  REFORM: "Реформа",
  MANUAL: "Ручное назначение",
} as const;
const name = z.string().trim().min(1).max(160);
const description = z.string().trim().max(2000);
const reason = z.string().trim().min(1).max(2000);
const magnitude = z.number().min(0);
const direction = z.enum(["INCREASE", "DECREASE"]);
const version = z.int().positive();
const turn = z.int().min(1).max(1_000_000_000);
const timing = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("permanent"), start: turn }),
  z.strictObject({ kind: z.literal("temporary"), start: turn, duration: turn }),
]);
export const reformEffectOptions = z.strictObject({
  name,
  description,
  timing,
});
export const effectCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("grant"),
    id: z.uuid(),
    stateId: z.uuid(),
    metricId: z.uuid(),
    name,
    description,
    magnitude,
    direction,
    timing,
    reason,
  }),
  z.strictObject({
    action: z.literal("configure"),
    id: z.uuid(),
    version,
    name,
    description,
    timing,
    reason,
  }),
  z.strictObject({
    action: z.literal("correct"),
    id: z.uuid(),
    version,
    name,
    description,
    metricId: z.uuid(),
    magnitude,
    direction,
    reason,
    confirmed: z.literal(true),
  }),
  z.strictObject({
    action: z.literal("revoke"),
    id: z.uuid(),
    version,
    reason,
    confirmed: z.literal(true),
  }),
]);
export type EffectTiming = z.infer<typeof timing>;
export type ReformEffectOptions = z.infer<typeof reformEffectOptions>;
export function lastEffectTurn(timing: EffectTiming) {
  return timing.kind === "temporary"
    ? timing.start + timing.duration - 1
    : null;
}
export function statusAt(
  effect: {
    start_turn: number | null;
    end_turn: number | null;
    revoked: number;
  },
  turn: number,
): EffectStatus {
  if (effect.revoked) return "REVOKED";
  if (effect.start_turn === null) return "PENDING";
  if (effect.start_turn > turn) return "PLANNED";
  return effect.end_turn !== null && effect.end_turn < turn
    ? "EXPIRED"
    : "ACTIVE";
}
export const effectFilters = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  state: z.uuid().optional().catch(undefined),
  metric: z.uuid().optional().catch(undefined),
  source: z.enum(["REFORM", "MANUAL"]).optional().catch(undefined),
  status: z
    .enum(["PENDING", "PLANNED", "ACTIVE", "EXPIRED", "REVOKED", "HISTORY"])
    .optional()
    .catch(undefined),
  turn: z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000_000)
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).max(10000).catch(1),
});
