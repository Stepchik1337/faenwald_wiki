"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { gameRequest } from "@/components/GameForms";
import {
  bindings,
  combineValue,
  compatibleOperations,
  configuredBounds,
  effectOperations,
  type Field,
  type Operation,
} from "@/domain/economy/modifiers";
import type { readModifierRules } from "@/server/economy-modifiers";

type Data = NonNullable<Awaited<ReturnType<typeof readModifierRules>>>;

export function EconomyRules({ data }: { data: Data }) {
  const router = useRouter();
  const [metricId, setMetricId] = useState(data.metrics[0]?.id ?? "");
  const metric = data.metrics.find(({ id }) => id === metricId);
  const rule = data.rules.find((item) => item.metricId === metricId);
  return (
    <details className="game-panel game-economy-rules">
      <summary>Применение в экономике и симулятор</summary>
      {data.rules.some(
        (rule) =>
          rule.enabled &&
          data.rules.some(
            (other) =>
              other.enabled &&
              other.target === rule.target &&
              other.field === rule.field &&
              (other.operation !== rule.operation ||
                (["ABSOLUTE", "COEFFICIENT"].includes(rule.operation) &&
                  other.dimension !== rule.dimension)),
          ),
      ) && (
        <p role="status">
          Для одной привязки настроены несовместимые правила. Если эффекты
          совпадут в одном ходе, итог отчёта будет заблокирован.
        </p>
      )}
      {!data.turn && <p>Настройки доступны после запуска календаря.</p>}
      {metric ? (
        <>
          <label>
            Игровой показатель
            <select
              value={metricId}
              onChange={(event) => setMetricId(event.target.value)}
            >
              {data.metrics.map(({ id, name }) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <RuleEditor
            key={metricId + ":" + (rule?.version ?? 0)}
            metric={metric}
            rule={rule}
            turn={data.turn}
            refresh={() => router.refresh()}
          />
        </>
      ) : (
        <p>Добавьте показатель в справочник реформ.</p>
      )}
    </details>
  );
}

function RuleEditor({
  metric,
  rule,
  turn,
  refresh,
}: {
  metric: Data["metrics"][number];
  rule?: Data["rules"][number];
  turn: number | null;
  refresh: () => void;
}) {
  const allowed = bindings.filter(
    ({ field }) => compatibleOperations(field, metric.units).length > 0,
  );
  const [field, setField] = useState<Field>(
    rule?.field ?? allowed[0]?.field ?? "growth",
  );
  const [target, setTarget] = useState(rule?.target ?? "domain");
  const [enabled, setEnabled] = useState(rule?.enabled ?? false);
  const [operation, setOperation] = useState<Operation>(
    rule?.operation ??
      compatibleOperations(field, metric.units)[0] ??
      "ABSOLUTE",
  );
  const [min, setMin] = useState(rule?.min?.toString() ?? "");
  const [max, setMax] = useState(rule?.max?.toString() ?? "");
  const [base, setBase] = useState("0.03");
  const [deltas, setDeltas] = useState(["0.5"]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const operations = compatibleOperations(field, metric.units);
  const binding = bindings.find((item) => item.field === field)!;
  const lower = min === "" ? null : Number(min);
  const upper = max === "" ? null : Number(max);
  const bounds = configuredBounds(field, lower, upper);
  const result =
    base.trim() && deltas.every((value) => value.trim())
      ? combineValue(Number(base), deltas.map(Number), operation)
      : NaN;
  const valid =
    bounds.valid &&
    Number.isFinite(result) &&
    result >= bounds.low &&
    result <= bounds.high;
  const modelUnit = {
    ABSOLUTE: metric.dimension || "абс.",
    PERCENT: "%",
    POINTS: "п. п.",
    COEFFICIENT: "коэффициент",
  }[metric.units];
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      await gameRequest("/api/manage/effects/economy", "POST", {
        metricId: metric.id,
        expectedVersion: rule?.version ?? 0,
        enabled,
        target,
        field,
        operation,
        min: lower,
        max: upper,
      });
      setMessage("Правило сохранено.");
      refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Не удалось сохранить правило.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="game-form">
      <p>
        Единица эффекта: {modelUnit}.{" "}
        {rule
          ? "Редакция " + rule.version + " · с хода " + rule.turn + "."
          : "Автоматическое применение ещё не настроено."}
      </p>
      {!allowed.length && <p>Для этой единицы нет системной привязки.</p>}
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={!allowed.length}
          onChange={(event) => setEnabled(event.target.checked)}
        />{" "}
        Применять автоматически с хода {turn ?? "—"}
      </label>
      <label>
        Область
        <select
          value={target}
          onChange={(event) => setTarget(event.target.value as typeof target)}
        >
          <option value="domain">Домен</option>
          <option value="vassals">Вассалы</option>
        </select>
      </label>
      <label>
        Системная привязка
        <select
          value={field}
          disabled={!allowed.length}
          onChange={(event) => {
            const value = event.target.value as Field;
            setField(value);
            setOperation(compatibleOperations(value, metric.units)[0]);
          }}
        >
          {allowed.map(({ field: key, label, unit }) => (
            <option value={key} key={key}>
              {label} · {unit}
            </option>
          ))}
        </select>
      </label>
      <label>
        Операция и объединение
        <select
          value={operation}
          disabled={!operations.length}
          onChange={(event) => setOperation(event.target.value as Operation)}
        >
          {operations.map((key) => (
            <option key={key} value={key}>
              {effectOperations[key]}
            </option>
          ))}
        </select>
      </label>
      <div className="game-fields">
        <label>
          Минимум ({binding.unit})
          <input
            type="number"
            step="any"
            value={min}
            onChange={(event) => setMin(event.target.value)}
          />
        </label>
        <label>
          Максимум ({binding.unit})
          <input
            type="number"
            step="any"
            value={max}
            onChange={(event) => setMax(event.target.value)}
          />
        </label>
      </div>
      <button
        type="button"
        className="primary"
        disabled={
          !turn ||
          busy ||
          (enabled && (!operations.includes(operation) || !bounds.valid)) ||
          (!rule && !enabled)
        }
        onClick={() => void save()}
      >
        Сохранить привязку
      </button>
      {message && <p role="status">{message}</p>}
      {operations.length > 0 && (
        <details className="game-panel">
          <summary>Симулятор без записи</summary>
          <label>
            Тестовое значение ({binding.unit})
            <input
              type="number"
              step="any"
              value={base}
              onChange={(event) => setBase(event.target.value)}
            />
          </label>
          {deltas.map((value, i) => (
            <label key={i}>
              Поправка {i + 1} ({modelUnit})
              <input
                type="number"
                step="any"
                value={value}
                onChange={(event) =>
                  setDeltas(
                    deltas.map((other, j) =>
                      i === j ? event.target.value : other,
                    ),
                  )
                }
              />
            </label>
          ))}
          <div className="game-actions">
            <button
              type="button"
              disabled={deltas.length >= 30}
              onClick={() => setDeltas([...deltas, "0"])}
            >
              Добавить поправку
            </button>
            <button
              type="button"
              disabled={deltas.length < 2}
              onClick={() => setDeltas(deltas.slice(0, -1))}
            >
              Удалить последнюю
            </button>
          </div>
          <p>
            {effectOperations[operation]} · {base} → [{deltas.join(", ")}] →{" "}
            {Number.isFinite(result)
              ? new Intl.NumberFormat("ru-RU", {
                  maximumFractionDigits: 8,
                }).format(result)
              : "—"}
          </p>
          <p role="status">
            {valid
              ? "В допустимых пределах выбранного поля."
              : "Итог вне допустимых пределов."}{" "}
            Связанные ограничения P и E проверяются в калькуляторе.
          </p>
        </details>
      )}
    </div>
  );
}
