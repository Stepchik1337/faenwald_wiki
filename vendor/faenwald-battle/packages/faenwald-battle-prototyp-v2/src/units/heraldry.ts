import type { AvatarCode } from "../state/avatar-code";
export const symbols = {
  ЛКо: "spearman_light",
  СКо: "spearman_medium",
  ТКо: "spearman_heavy",
  ЛПо: "infantry_light",
  СПо: "infantry_medium",
  ТПо: "infantry_heavy",
  ЛКа: "cavalry_light",
  СКа: "cavalry_medium",
  ТКа: "cavalry_heavy",
  Луч: "archer",
  КЛуч: "horse_archer",
  Лонг: "longbowman",
  Арб: "crossbowman",
} as const satisfies Record<AvatarCode, string>;
// The original deployment exercise uses its own labels, without armour tiers.
const legacy: Record<string, string> = {
  ТКО: symbols.ТКо,
  КОП: symbols.СКо,
  МЧН: symbols.СПо,
  Инж: "engineers",
  Мед: "medics",
};
export type Side = "blue" | "red" | "neutral";
export const baseUrl = "/battle-heraldry/v1/";
export function token(code: string, side: Side = "neutral", base?: string) {
  const k = base || code;
  const file = Object.hasOwn(symbols, k)
    ? symbols[k as AvatarCode]
    : Object.hasOwn(legacy, k)
      ? legacy[k]
      : "custom_unit";
  const team = side === "blue" || side === "red" ? side : "neutral";
  return baseUrl + "tokens/" + team + "/" + file + ".webp";
}
export function rankText(rank?: number) {
  return rank && Number.isInteger(rank) && rank >= 1 && rank <= 6
    ? ["I", "II", "III", "IV", "V", "VI"][rank - 1]
    : undefined;
}
export function arc(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}
export function detail(width: number) {
  return width < 52 ? "far" : width < 96 ? "normal" : "close";
}
export function ratio(n: number, max: number) {
  return max > 0 ? Math.min(1, Math.max(0, n / max)) : 0;
}
