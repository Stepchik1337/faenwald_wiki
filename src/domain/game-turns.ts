import { z } from "zod";

export type GameTurn = {
  id: string;
  number: number;
  name: string | null;
  start_year: number;
  end_year: number;
  starts_at: string;
  ends_at: string;
  status: "PLANNED" | "ACTIVE" | "COMPLETED";
  completed_at: string | null;
};

const timeZone = z
  .string()
  .max(80)
  .refine((value) => {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat("ru", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Укажите часовой пояс IANA, например Europe/Moscow.");

const schedule = {
  years: z.number().int().min(1).max(100),
  hours: z.number().int().min(1).max(8760),
  timeZone,
};
const expected = {
  turnId: z.uuid(),
  revision: z.number().int().positive(),
};
const instant = z.iso.datetime({ offset: true });
export const turnCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("initialize"),
    ...schedule,
    startYear: z.number().int().min(-100000).max(100000),
    endsAt: instant,
    name: z.string().trim().min(1).max(120).optional(),
  }),
  z.strictObject({
    action: z.literal("schedule"),
    ...expected,
    ...schedule,
    name: z.string().trim().min(1).max(120).nullable(),
  }),
  z.strictObject({ action: z.literal("pause"), ...expected }),
  z.strictObject({ action: z.literal("resume"), ...expected }),
  z.strictObject({ action: z.literal("extend"), ...expected, endsAt: instant }),
  z.strictObject({
    action: z.literal("force"),
    ...expected,
    confirmed: z.literal(true),
  }),
]);
export type TurnCommand = z.infer<typeof turnCommand>;

export function formatTurnDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
