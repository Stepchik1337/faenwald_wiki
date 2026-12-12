import { z } from "zod";
import { orderStatuses } from "./game-orders";
import { reportLabels } from "./administration";

export const queueTypes = {
  order: "Игровые приказы",
  report: "Отчётность",
  state: "Государства",
} as const;
export type QueueType = keyof typeof queueTypes;

export const queueStatuses = {
  SUBMITTED: { kind: "order", label: orderStatuses.SUBMITTED },
  REVIEW: { kind: "order", label: orderStatuses.REVIEW },
  unreviewed: { kind: "report", label: reportLabels.unreviewed },
  attention: { kind: "report", label: reportLabels.attention },
  overdue: { kind: "report", label: reportLabels.overdue },
  DRAFT: { kind: "state", label: "Ожидает активации" },
} as const;

export const queueFilters = z.object({
  queueType: z.enum(["order", "report", "state"]).optional().catch(undefined),
  queueStatus: z
    .enum([
      "SUBMITTED",
      "REVIEW",
      "unreviewed",
      "attention",
      "overdue",
      "DRAFT",
    ])
    .optional()
    .catch(undefined),
  queueTurn: z.uuid().optional().catch(undefined),
  queueState: z.string().trim().max(120).optional().catch(undefined),
  queuePage: z.coerce.number().int().min(1).max(10000).catch(1),
});
export type QueueQuery = z.output<typeof queueFilters>;

export type QueueItem = {
  kind: QueueType;
  status: keyof typeof queueStatuses;
  item_id: string;
  state_id: string;
  state_name: string;
  title: string;
  turn_id: string | null;
  turn: number | null;
  assignee: string | null;
  occurred: string;
};

export function queueHref(query: Partial<QueueQuery>) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(query)) {
    if (val && (key !== "queuePage" || val !== 1)) params.set(key, String(val));
  }
  return "/manage" + (params.size ? "?" + params : "") + "#queue";
}

export function queueReturn(raw: unknown) {
  if (
    typeof raw !== "string" ||
    raw.length > 1024 ||
    !/^\/manage(?:\?|#|$)/.test(raw)
  )
    return null;
  const url = new URL(raw, "https://office.invalid");
  if (url.pathname !== "/manage") return null;
  return queueHref(queueFilters.parse(Object.fromEntries(url.searchParams)));
}
