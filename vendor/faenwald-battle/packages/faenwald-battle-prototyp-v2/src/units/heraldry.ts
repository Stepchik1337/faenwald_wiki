import type { AvatarCode } from "../state/avatar-code";

export const emblems = {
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
  Инж: "engineers",
  Мед: "medics",
} as const satisfies Record<AvatarCode | "Инж" | "Мед", string>;

export const counterRoot = "/battle-counters/";
export function counterURL(code: string, side?: string, base?: string) {
  const key = Object.prototype.hasOwnProperty.call(emblems, code) ? code : base;
  const asset =
    key && Object.prototype.hasOwnProperty.call(emblems, key)
      ? emblems[key as keyof typeof emblems]
      : "custom_unit";
  const color = side === "blue" || side === "red" ? side : "neutral";
  return counterRoot + "tokens/" + color + "/" + asset + ".webp";
}

export function detail(width: number) {
  return width < 50 ? "far" : width < 100 ? "normal" : "near";
}
export function turnDelta(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}
export function rankLabel(rank?: number) {
  return rank && Number.isInteger(rank)
    ? (["", "I", "II", "III", "IV", "V", "VI"][rank] ?? "")
    : "";
}
export function fraction(value: number, max: number) {
  return max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
}
