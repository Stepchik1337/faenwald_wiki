import { allows } from "@/domain/accounts";
import type { Player } from "./player-workspace";
const sections = [
  ["overview", "Обзор", "", "flag"],
  ["economy", "Экономика", "?module=economy", "scales"],
  ["reports", "Отчётность", "/reports", "book"],
  ["orders", "Канцелярия", "/orders", "scroll"],
  ["effects", "Игровые модификаторы", "/effects", "layers"],
  ["settings", "Управление", "?module=settings", "sliders"],
] as const;
export type Section = (typeof sections)[number][0];
export function navigation(data: Player, state: Player["choices"][number]) {
  return sections.filter(
    ([key]) =>
      key === "overview" ||
      (key === "settings"
        ? data.access.members ||
          allows(data.account, "state.edit.all") ||
          (state.status !== "ARCHIVED" &&
            allows(data.account, "state.edit.own"))
        : data.access[key]),
  );
}
