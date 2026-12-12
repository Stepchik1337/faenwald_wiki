import {
  effectOperations,
  type ModifierContext,
} from "@/domain/economy/modifiers";
import { previewModifiedReport } from "@/domain/game-reports";
import { effectText } from "@/domain/reforms";
import { number } from "@/components/economy/Fields";

type Preview = ReturnType<typeof previewModifiedReport>;
type Change = Omit<Preview["impact"]["changes"][number], "effects">;
type Totals = Preview["baselineTotals"];

function display(value: number | null, unit: string) {
  return unit === "доля" && value !== null
    ? effectText(value * 100, "PERCENT", "", false)
    : number(value);
}

export function ModifierImpact({
  context,
  changes,
  baseline,
  actual,
}: {
  context: ModifierContext;
  changes: Change[];
  baseline: Totals;
  actual: Totals;
}) {
  const disconnected = context.effects.filter(
    (effect) => !effect.rule?.enabled,
  );
  const rows = [
    ["Доход", baseline?.income, actual?.income],
    ["Расходы", baseline?.expenses, actual?.expenses],
    ["Казна после хода", baseline?.closing, actual?.closing],
  ] as const;
  return (
    <details className="report-explainer">
      <summary>
        Влияние игровых модификаторов{" "}
        {context.effects.length > 0 && "· " + context.effects.length}
      </summary>
      {!context.effects.length && <p>На этом ходе нет действующих эффектов.</p>}
      {changes.map((change) => (
        <div className="report-check" key={change.target + "." + change.field}>
          <div>
            <strong>
              {change.target === "domain" ? "Домен" : "Вассалы"} ·{" "}
              {change.label}
            </strong>
            <div>
              {display(change.base, change.unit)} →{" "}
              {display(change.actual, change.unit)}
            </div>
            {change.actual !== null && (
              <small>
                Изменение{" "}
                {change.unit === "доля"
                  ? effectText((change.actual - change.base) * 100, "POINTS")
                  : display(change.actual - change.base, change.unit)}
              </small>
            )}
          </div>
          <div>
            <small>{effectOperations[change.operation]}</small>
            <ul>
              {context.effects
                .filter(
                  ({ rule }) =>
                    rule?.enabled &&
                    rule.target === change.target &&
                    rule.field === change.field,
                )
                .map((effect) => (
                  <li key={effect.id}>
                    {effect.name ?? effect.metric} ·{" "}
                    {effectText(effect.signed, effect.units, effect.dimension)}
                    <small>
                      {" "}
                      ·{" "}
                      {effect.source === "REFORM"
                        ? "Реформа"
                        : effect.source === "MANUAL"
                          ? "Назначение администрации"
                          : "Источник ограничен"}
                    </small>
                  </li>
                ))}
            </ul>
          </div>
        </div>
      ))}
      {disconnected.length > 0 && (
        <div>
          <strong>Не учитываются автоматически</strong>
          <ul>
            {disconnected.map((effect) => (
              <li key={effect.id}>
                {effect.name ?? effect.metric} ·{" "}
                {effectText(effect.signed, effect.units, effect.dimension)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {changes.length > 0 && baseline && actual && (
        <dl className="report-facts">
          {rows.map(([label, before, after]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {number(before)} → {number(after)}{" "}
                <small>· Δ {number(after! - before!)}</small>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}
