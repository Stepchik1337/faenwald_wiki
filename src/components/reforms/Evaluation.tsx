"use client";
import { useState } from "react";
import {
  calculateEffect,
  categories,
  effectText,
  effectUnits,
  reformCategories,
  type Criteria,
  type Evaluation,
  type Metric,
  type ReformResult,
} from "@/domain/reforms";

export function CriteriaList({
  criteria,
}: {
  criteria: NonNullable<Criteria>["criteria"];
}) {
  return (
    <dl className="reform-criteria">
      {criteria.map((item) => (
        <div key={item.id}>
          <dt>
            {item.name} · до {item.points} баллов
          </dt>
          <dd>{item.description}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PublishedReform({ result }: { result: ReformResult }) {
  return (
    <section className="reform-result">
      <h3>{reformCategories[result.category]}</h3>
      {result.outcome === "REJECTED" ? (
        <p>Реформа отклонена. Эффект не выдан.</p>
      ) : (
        <>
          <p>
            {result.metricName} · {effectUnits[result.units]}
          </p>
          <p>
            <strong className="reform-score">
              {result.score} / {result.maxScore}
            </strong>{" "}
            баллов ·
            <strong className="reform-score">
              {" "}
              {effectText(result.effect, result.units, result.dimension)}
            </strong>
          </p>
          <p>
            Диапазон величины эффекта ·{" "}
            {effectText(result.min, result.units, result.dimension, false)} —{" "}
            {effectText(result.max, result.units, result.dimension, false)}
          </p>
          <p>Эффект зарегистрирован. В игровых расчётах пока не учитывается.</p>
          <details>
            <summary>Критерии оценки · версия {result.criteriaVersion}</summary>
            <CriteriaList criteria={result.criteria} />
          </details>
        </>
      )}
    </section>
  );
}

export function ReformEvaluation({
  setup,
  onChange,
  correction,
  reconfirm,
}: {
  setup: { metrics: Metric[]; criteria: Criteria | null };
  onChange: (selection: Evaluation | null | undefined) => void;
  correction: boolean;
  reconfirm: boolean;
}) {
  const [mode, setMode] = useState<"ordinary" | "approve" | "reject">(
    "ordinary",
  );
  const [category, setCategory] =
    useState<keyof typeof reformCategories>("small");
  const [metricId, setMetric] = useState("");
  const [score, setScore] = useState("");
  const metric = setup.metrics.find(
    (item) => item.id === metricId && item.ranges[category]?.enabled,
  );
  const range = metric?.ranges[category];
  function update(
    nextMode: typeof mode,
    nextCategory: typeof category,
    id: string,
    value: string,
  ) {
    const picked = setup.metrics.find(
      (item) => item.id === id && item.ranges[nextCategory]?.enabled,
    );
    const numeric = Number(value);
    if (nextMode === "ordinary") onChange(undefined);
    else if (nextMode === "reject")
      onChange({ outcome: "REJECTED", category: nextCategory });
    else if (
      picked &&
      setup.criteria &&
      value.trim() &&
      numeric >= 0 &&
      numeric <= 100
    )
      onChange({
        outcome: "GRANTED",
        category: nextCategory,
        metricId: picked.id,
        metricVersion: picked.version,
        score: numeric,
        criteriaVersion: setup.criteria.version,
      });
    else onChange(null);
  }
  return (
    <section className="reform-evaluation">
      <h3>Оценка реформы</h3>
      <label>
        Решение по реформе
        <select
          value={mode}
          onChange={(e) => {
            const next = e.target.value as typeof mode;
            setMode(next);
            update(next, category, metricId, score);
          }}
        >
          <option value="ordinary">
            {correction ? "Сохранить прежнюю оценку" : "Обычный приказ"}
          </option>
          <option value="approve">Выдать эффект</option>
          <option value="reject">Отклонить реформу</option>
        </select>
      </label>
      {mode !== "ordinary" && (
        <label>
          Категория реформы
          <select
            value={category}
            onChange={(e) => {
              const next = e.target.value as typeof category;
              setCategory(next);
              setMetric("");
              update(mode, next, "", score);
            }}
          >
            {categories.map((key) => (
              <option key={key} value={key}>
                {reformCategories[key]}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode === "approve" && (
        <>
          {!setup.criteria && <p>Общие критерии пока не опубликованы.</p>}
          <label>
            Игровой показатель
            <select
              value={metricId}
              onChange={(e) => {
                setMetric(e.target.value);
                update(mode, category, e.target.value, score);
              }}
            >
              <option value="">Выберите показатель</option>
              {setup.metrics
                .filter((item) => item.ranges[category]?.enabled)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </label>
          {metric && range && (
            <>
              {metric.description && <p>{metric.description}</p>}
              <p>
                {effectUnits[metric.units]} ·{" "}
                {effectText(range.min, metric.units, metric.dimension, false)} —{" "}
                {effectText(range.max, metric.units, metric.dimension, false)}
              </p>
            </>
          )}
          <label>
            Общая оценка
            <input
              type="number"
              min={0}
              max={100}
              step="any"
              value={score}
              onChange={(e) => {
                setScore(e.target.value);
                update(mode, category, metricId, e.target.value);
              }}
            />
          </label>
          <label>
            Выбрать баллы
            <input
              type="range"
              step="any"
              min={0}
              max={100}
              value={score || 0}
              onChange={(e) => {
                setScore(e.target.value);
                update(mode, category, metricId, e.target.value);
              }}
            />
          </label>
          {reconfirm && (
            <p>
              Проверьте обновлённый диапазон и выберите оценку заново. Текст
              вердикта сохранён в редакторе.
            </p>
          )}
          {reconfirm && metric && range && setup.criteria && (
            <button
              type="button"
              onClick={() => update(mode, category, metricId, score)}
            >
              Подтвердить актуальный расчёт
            </button>
          )}
          {metric &&
            range &&
            score &&
            Number(score) >= 0 &&
            Number(score) <= 100 && (
              <p aria-live="polite">
                Предпросмотр ·{" "}
                <strong className="reform-score">
                  {effectText(
                    calculateEffect(
                      Number(score),
                      range.min,
                      range.max,
                      metric.direction,
                    ),
                    metric.units,
                    metric.dimension,
                  )}
                </strong>
              </p>
            )}
        </>
      )}
      {setup.criteria && (
        <details>
          <summary>Критерии оценки · версия {setup.criteria.version}</summary>
          <CriteriaList criteria={setup.criteria.criteria} />
        </details>
      )}
    </section>
  );
}
