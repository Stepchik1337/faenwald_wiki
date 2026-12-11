"use client";
import { useState } from "react";
import { formatMetric, type MetricId } from "@/domain/world-analytics";
import type { ComparisonRow, WorldPoint } from "@/server/world-analytics";

const colors = [
  "#d0ad73",
  "#a6b27c",
  "#c7887d",
  "#99aec8",
  "#b79cbf",
  "#d5a78c",
  "#86b6ae",
  "#d4c089",
];
function seriesColors(states: { id: string }[]) {
  const available = new Set(colors);
  return new Map(
    states
      .map((state) => state.id)
      .sort()
      .map((id) => {
        const hash =
          Array.from(id).reduce(
            (sum, c) => Math.imul(sum, 31) + c.charCodeAt(0),
            0,
          ) >>> 0;
        const choices = Array.from(
          { length: colors.length },
          (_, i) => colors[(hash + i) % colors.length],
        );
        const color =
          choices.find((choice) => available.has(choice)) ??
          colors[hash % colors.length];
        available.delete(color);
        return [id, color];
      }),
  );
}

export function WorldTrend({
  points,
  states,
  metric,
  rank = false,
  showSample = false,
}: {
  points: WorldPoint[];
  states: { id: string; name: string }[];
  metric: MetricId;
  rank?: boolean;
  showSample?: boolean;
}) {
  const palette = seriesColors(states);
  const [hidden, setHidden] = useState<string[]>([]);
  const [active, setActive] = useState<string>(
    points.length ? points.at(-1)!.id + ":" + points.at(-1)!.turn : "",
  );
  const visible = points.filter((point) => !hidden.includes(point.id));
  const selected =
    visible.find((point) => point.id + ":" + point.turn === active) ??
    visible.at(-1);
  if (!points.length)
    return (
      <p className="atlas-empty">Сопоставимых отчётов для графика пока нет.</p>
    );
  const turnMin = Math.min(...points.map((point) => point.turn));
  const turnMax = Math.max(...points.map((point) => point.turn));
  const value = (point: WorldPoint) => (rank ? point.rank : point.value);
  const min = rank ? 1 : Math.min(...visible.map(value));
  const max = rank
    ? Math.max(...visible.map((point) => point.sample), 1)
    : Math.max(...visible.map(value));
  const x = (turn: number) =>
    turnMax === turnMin
      ? 300
      : 40 + ((turn - turnMin) / (turnMax - turnMin)) * 520;
  const y = (v: number) =>
    max === min
      ? 108
      : rank
        ? 29 + ((v - min) / (max - min)) * 160
        : 189 - ((v - min) / (max - min)) * 160;
  return (
    <div className="atlas-trend">
      {states.length > 1 && (
        <div className="atlas-legend" aria-label="Серии графика">
          {states.map((state) => (
            <button
              type="button"
              key={state.id}
              aria-pressed={!hidden.includes(state.id)}
              onClick={() =>
                setHidden((current) =>
                  current.includes(state.id)
                    ? current.filter((id) => id !== state.id)
                    : [...current, state.id],
                )
              }
            >
              <i style={{ background: palette.get(state.id) }} />
              {state.name}
            </button>
          ))}
        </div>
      )}
      {!selected ? (
        <p className="atlas-empty">Выберите хотя бы одну серию.</p>
      ) : (
        <>
          {!rank && (
            <div className="atlas-axis-values">
              <span>Мин. {formatMetric(metric, min)}</span>
              <span>Макс. {formatMetric(metric, max)}</span>
            </div>
          )}
          <svg
            className="atlas-plot"
            viewBox="0 0 600 220"
            role="group"
            aria-label={rank ? "История позиции" : "Сравнительная динамика"}
          >
            <path
              className="atlas-grid"
              d="M40 29H560 M40 109H560 M40 189H560"
            />
            {states.map((state) => {
              const series = visible.filter((point) => point.id === state.id);
              const segments = series.slice(1).flatMap((point, index) => {
                const before = series[index];
                return point.turn === before.turn + 1
                  ? [
                      `M${x(before.turn)} ${y(value(before))}L${x(point.turn)} ${y(value(point))}`,
                    ]
                  : [];
              });
              return (
                <g key={state.id} style={{ color: palette.get(state.id) }}>
                  <path
                    d={segments.join(" ")}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                  />
                  {series.map((point) => {
                    const key = point.id + ":" + point.turn;
                    const label = `${state.name}, ход ${point.turn}: ${rank ? `место ${point.rank} из ${point.sample}, ` : ""}${formatMetric(metric, point.value)}`;
                    return (
                      <g
                        key={key}
                        tabIndex={0}
                        role="button"
                        aria-label={label}
                        aria-pressed={selected.id + ":" + selected.turn === key}
                        onFocus={() => setActive(key)}
                        onPointerEnter={() => setActive(key)}
                        onClick={() => setActive(key)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setActive(key);
                          }
                        }}
                      >
                        <title>{label}</title>
                        <circle
                          cx={x(point.turn)}
                          cy={y(value(point))}
                          r={13}
                          fill="transparent"
                        />
                        <circle
                          cx={x(point.turn)}
                          cy={y(value(point))}
                          r={selected.id + ":" + selected.turn === key ? 6 : 4}
                          fill="currentColor"
                        />
                      </g>
                    );
                  })}
                </g>
              );
            })}
            <text x="40" y="214">
              Ход {turnMin}
            </text>
            {turnMax !== turnMin && (
              <text x="560" textAnchor="end" y="214">
                Ход {turnMax}
              </text>
            )}
          </svg>
          <p className="atlas-point" role="status">
            {states.find((state) => state.id === selected.id)?.name} · Ход{" "}
            {selected.turn} · {formatMetric(metric, selected.value)}
            {rank && ` · место ${selected.rank} из ${selected.sample}`}
            {showSample && ` · отчётов в выборке ${selected.sample}`}
          </p>
        </>
      )}
    </div>
  );
}

export function WorldBars({
  states,
  ids,
}: {
  states: ComparisonRow[];
  ids: MetricId[];
}) {
  const palette = seriesColors(states);
  const [chosen, setChosen] = useState<MetricId>(ids[0]);
  const id = ids.includes(chosen) ? chosen : ids[0];
  if (!id) return null;
  const extent = Math.max(
    1,
    ...states.map((state) => Math.abs(state.values[id] ?? 0)),
  );
  return (
    <div className="atlas-bars">
      <label>
        Показатель диаграммы{" "}
        <select
          value={id}
          onChange={(event) => setChosen(event.target.value as MetricId)}
        >
          {ids.map((key) => (
            <option key={key} value={key}>
              {titles[key]}
            </option>
          ))}
        </select>
      </label>
      {states.map((state) => {
        const value = state.values[id];
        return (
          <div className="atlas-barrow" key={state.id}>
            <span>{state.name}</span>
            <strong>{formatMetric(id, value)}</strong>
            <div className="atlas-track" aria-hidden="true">
              {value != null && (
                <i
                  style={{
                    background: palette.get(state.id),
                    width: `${(Math.abs(value) / extent) * 50}%`,
                    left: `${value < 0 ? 50 - (Math.abs(value) / extent) * 50 : 50}%`,
                  }}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

import { metrics } from "@/domain/world-analytics";
const titles = Object.fromEntries(
  Object.entries(metrics).map(([id, item]) => [id, item.title]),
);
