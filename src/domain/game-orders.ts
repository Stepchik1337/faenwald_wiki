import { z } from "zod";
import { reformEffectOptions } from "./game-effects";
import { evaluationSchema } from "./reforms";

export const orderStatuses = {
  SUBMITTED: "Подан",
  REVIEW: "На рассмотрении",
  RETURNED: "Возвращён на доработку",
  RESOLVED: "Отсужен",
  WITHDRAWN: "Отозван",
} as const;
export type OrderStatus = keyof typeof orderStatuses;
export const verdictLimit = 24000;

const version = z.int().positive();
const title = z.string().trim().min(1).max(160);
const body = z
  .string()
  .refine(
    (value) => !!value.trim() && !value.includes("\0"),
    "Проверьте текст приказа.",
  );
const verdict = z.string().trim().min(1).max(verdictLimit);

export const orderCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("submit"), turn: z.uuid(), title, body }),
  z.strictObject({ action: z.literal("revise"), version, title, body }),
  z.strictObject({ action: z.enum(["withdraw", "review"]), version }),
  z.strictObject({ action: z.literal("assign"), version, assignee: z.uuid() }),
  z.strictObject({
    action: z.literal("return"),
    version,
    reason: z.string().trim().min(1).max(2000),
  }),
  z.strictObject({
    action: z.literal("draft"),
    version,
    body: z.string().max(verdictLimit),
  }),
  z.strictObject({
    action: z.enum(["publish", "correct"]),
    version,
    body: verdict,
    evaluation: evaluationSchema.optional(),
    modifier: reformEffectOptions.optional(),
    effectCorrectionReason: z.string().trim().min(1).max(2000).optional(),
    confirmed: z.literal(true),
  }),
  z.strictObject({
    action: z.literal("visibility"),
    version,
    visibility: z.enum(["PRIVATE", "PUBLIC"]),
    confirmed: z.literal(true),
  }),
]);

const date = z.iso.date().optional().catch(undefined);
export const orderFilters = z.object({
  turn: z.uuid().optional().catch(undefined),
  state: z.uuid().optional().catch(undefined),
  status: z.enum(orderStatusesKeys()).optional().catch(undefined),
  q: z.string().trim().max(120).optional().catch(undefined),
  author: z.string().trim().max(80).optional().catch(undefined),
  assignee: z.string().trim().max(80).optional().catch(undefined),
  since: date,
  until: date,
  mine: z.literal("1").optional().catch(undefined),
  sort: z.literal("oldest").optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10000).catch(1),
});
function orderStatusesKeys() {
  return Object.keys(orderStatuses) as OrderStatus[];
}
