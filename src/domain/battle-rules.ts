export * from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
export * from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/resolution";

import {
  land,
  type BattleRuleset,
} from "../../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";

export function publicationIssues(r: BattleRuleset) {
  const issues: string[] = [];
  if (r.params.ratio < 0 || !Number.isFinite(r.params.ratio))
    issues.push("Укажите базу морали в процентах от атаки.");
  if (r.inclusive === null)
    issues.push("Выберите, действует ли ослабление на самом пороге здоровья.");
  for (const key of ["plain", "hills", "path"] as const)
    if (!r.terrain[key].pass)
      issues.push(
        `В разделе «Местность» разрешите вход на стартовую клетку «${land[key]}».`,
      );
  return issues;
}
